/**
 * @description Casos de regresión para la carga y el consumo de configuración.
 * @param {Object} tp - Instancia de Templater.
 * @returns {Object<Function>} Casos ordenados y nombrados para el coordinador.
 */

const assertEqual = (actual, expected, message) => {
    if (!Object.is(actual, expected)) {
        throw new Error(`${message}: esperado ${expected}, recibido ${actual}`);
    }
};

const assertJsonEqual = (actual, expected, message) => {
    const actualJson = JSON.stringify(actual);
    const expectedJson = JSON.stringify(expected);
    if (actualJson !== expectedJson) {
        throw new Error(`${message}: esperado ${expectedJson}, recibido ${actualJson}`);
    }
};

module.exports = function (tp) {
    const createConfigTp = ({ argo, config = {}, obAPI = tp.user["tS-obAPI"] }) => ({
        app: tp.app,
        config,
        user: {
            "tS-Argo": () => argo,
            "tS-SimpleTP": () => ({ confirm: async () => false, prompt: async () => null, suggester: async () => null }),
            "tS-obAPI": obAPI,
            "tS-configDefaults": tp.user["tS-configDefaults"],
            "tS-configWizardSchema": tp.user["tS-configWizardSchema"],
            "tS-resolveConfig": tp.user["tS-resolveConfig"],
        },
    });

    const createArgoStub = ({ exists = true, data, error } = {}) => ({
        exists: () => exists,
        read: async () => {
            if (error) { throw error; }
            return { clone: () => structuredClone(data) };
        },
    });

    const createSilentObAPIStub = () => () => ({
        notify: () => {},
        fail: ({ message, cause } = {}) => { throw cause ?? new Error(message); },
    });

    const createConsoleCapture = (fn) => {
        const methods = ["trace", "debug", "log", "warn", "error"];
        const original = Object.fromEntries(methods.map((method) => [method, console[method]]));
        const calls = [];
        try {
            for (const method of methods) {
                console[method] = (...args) => calls.push({ method, args });
            }
            fn(calls);
        } finally {
            for (const method of methods) { console[method] = original[method]; }
        }
        return calls;
    };

    async function loadedConfigDrivesNotify() {
        const configTp = createConfigTp({ argo: tp.user["tS-Argo"](tp) });
        const loaded = await tp.user["tS-config"](configTp).load();
        const notification = loaded.notification;
        const notifyTp = {
            config: { TemplaterSuit: loaded },
            user: {
                "tS-obAPI": tp.user["tS-obAPI"],
                "tS-resolveConfig": tp.user["tS-resolveConfig"],
            },
        };
        const { notify } = tp.user["tS-obAPI"](notifyTp);
        const originalNoticeDescriptor = Object.getOwnPropertyDescriptor(globalThis, "Notice");
        const notices = [];
        let consoleCalls;

        try {
            globalThis.Notice = function (message, duration) { notices.push({ message, duration }); };
            consoleCalls = createConsoleCapture(() => {
                const levels = ["trace", "debug", "info", "warn", "error", "silent"];
                const thresholdIndex = levels.indexOf(notification.level);
                if (thresholdIndex > 0) {
                    notify({ message: "nivel inferior", level: levels[thresholdIndex - 1] });
                }
                notify({ message: "configuración cargada", level: notification.level });
            });
        } finally {
            if (originalNoticeDescriptor) {
                Object.defineProperty(globalThis, "Notice", originalNoticeDescriptor);
            } else {
                delete globalThis.Notice;
            }
        }

        if (notification.level === "silent") {
            assertEqual(notices.length, 0, "el nivel silent debe suprimir Notice");
            assertEqual(consoleCalls.length, 0, "el nivel silent debe suprimir la salida de consola");
        } else if (notification.target === "notice") {
            assertJsonEqual(
                notices,
                [{ message: "configuración cargada", duration: notification.duration }],
                "notify debe usar el destino y la duración cargados",
            );
            assertEqual(consoleCalls.length, 1, "el nivel del umbral debe producir una salida");
        } else {
            assertEqual(consoleCalls.length, 1, "notify debe usar el destino console cargado");
        }
        if (notification.target !== "notice") {
            assertEqual(notices.length, 0, "notify no debe crear Notice si el destino cargado es console");
        }

        return "pass";
    }

    async function defaultsUnknownAndInvalidValues() {
        const defaults = tp.user["tS-configDefaults"]();
        const configured = {
            defaultDateFormat: "YYYY/MM/DD",
            notification: { level: "warn", customNotice: "preservada" },
            customOption: "preservada",
        };
        const configTp = createConfigTp({
            argo: createArgoStub({ data: configured }),
            obAPI: createSilentObAPIStub(),
        });
        const loaded = await tp.user["tS-config"](configTp).load();

        assertEqual(loaded.defaultSelectorLimit, defaults.defaultSelectorLimit, "una propiedad conocida ausente debe usar su default");
        assertEqual(loaded.defaultDateFormat, configured.defaultDateFormat, "las propiedades conocidas válidas deben conservar su valor");
        assertEqual(loaded.notification.level, configured.notification.level, "una clave de notificación desconocida no debe alterar el nivel configurado");
        assertEqual(loaded.customOption, configured.customOption, "las propiedades desconocidas deben conservarse");
        assertEqual(loaded.notification.customNotice, "preservada", "las propiedades de notificación desconocidas deben conservarse");

        const invalidConfigTp = createConfigTp({
            argo: createArgoStub({ data: { defaultSelectorLimit: "inválido", defaultDateFormat: "DD/MM/YYYY", customOption: true } }),
            obAPI: createSilentObAPIStub(),
        });
        const invalidLoaded = await tp.user["tS-config"](invalidConfigTp).load();
        assertEqual(invalidLoaded.defaultSelectorLimit, defaults.defaultSelectorLimit, "una propiedad conocida inválida debe usar su default");
        assertEqual(invalidLoaded.defaultDateFormat, "DD/MM/YYYY", "el valor válido de otra propiedad debe conservarse");
        assertEqual(invalidLoaded.customOption, true, "la propiedad desconocida debe mantenerse ante otra propiedad inválida");
        return "pass";
    }

    async function missingFileAndSyntaxError() {
        const defaults = tp.user["tS-configDefaults"]();
        const missingTp = createConfigTp({ argo: createArgoStub({ exists: false }) });
        const missingLoaded = await tp.user["tS-config"](missingTp).load();
        assertJsonEqual(missingLoaded, defaults, "si falta el archivo, load debe devolver los defaults");

        const syntaxTp = createConfigTp({ argo: createArgoStub({ error: new SyntaxError("JSON inválido") }) });
        const syntaxLoaded = await tp.user["tS-config"](syntaxTp).load();
        assertJsonEqual(syntaxLoaded, defaults, "ante SyntaxError, esa llamada debe devolver los defaults");
        assertEqual(Object.hasOwn(syntaxTp.config, "TemplaterSuit"), false, "SyntaxError no debe exigir instalar defaults en tp.config");
        return "pass";
    }

    return { loadedConfigDrivesNotify, defaultsUnknownAndInvalidValues, missingFileAndSyntaxError };
};
