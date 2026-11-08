/**
 * @description Casos mínimos de regresión para los contratos de Templater-Suit.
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

const captureConsole = async (fn) => {
    const methods = ["trace", "debug", "log", "warn", "error"];
    const original = Object.fromEntries(methods.map((method) => [method, console[method]]));
    const calls = [];

    try {
        for (const method of methods) {
            console[method] = (...args) => calls.push({ method, args });
        }
        return await fn(calls);
    } finally {
        for (const method of methods) { console[method] = original[method]; }
    }
};

module.exports = function (tp) {
    const createObAPITestTp = (notification) => ({
        config: { TemplaterSuit: { notification } },
        user: {
            "tS-resolveConfig": tp.user["tS-resolveConfig"],
            "tS-obAPI": tp.user["tS-obAPI"],
        },
    });

    async function notificationFiltering() {
        const testTp = createObAPITestTp({ level: "warn", target: "console" });
        const { notify } = tp.user["tS-obAPI"](testTp);

        await captureConsole(async (calls) => {
            notify({ message: "filtrada", level: "info" });
            assertEqual(calls.length, 0, "El nivel info debe quedar filtrado antes de probar warn");

            notify({ message: "visible", level: "warn" });
            assertEqual(calls.length, 1, "El nivel warn debe generar una sola llamada");
            assertEqual(calls[0].method, "warn", "El nivel warn debe usar console.warn");
            assertEqual(calls[0].args[0], "visible", "Debe conservarse el mensaje notificado");
        });
        return "pass";
    }

    async function failAndAttempt() {
        const testTp = createObAPITestTp({ level: "silent", target: "console" });
        const { fail, attempt } = tp.user["tS-obAPI"](testTp);
        const expectedCause = new Error("causa esperada");
        let receivedCause;

        try {
            fail({ message: "fallo esperado", cause: expectedCause });
        } catch (error) {
            receivedCause = error;
        }
        assertEqual(receivedCause, expectedCause, "fail debe propagar cause");

        assertEqual(await attempt({ fn: async () => "éxito" }), "éxito", "attempt debe conservar el éxito");
        assertEqual(
            await attempt({ fn: async () => { throw new Error("inicial"); }, fallback: async () => "fallback" }),
            "fallback",
            "attempt debe devolver el fallback",
        );

        const finalCause = new Error("fallo final");
        receivedCause = undefined;
        try {
            await attempt({
                fn: async () => { throw new Error("inicial"); },
                fallback: async () => { throw finalCause; },
            });
        } catch (error) {
            receivedCause = error;
        }
        assertEqual(receivedCause, finalCause, "attempt debe propagar el error del fallback fallido");
        return "pass";
    }

    async function pathOperations() {
        const obAPI = tp.user["tS-obAPI"](createObAPITestTp({ level: "silent" }));

        assertEqual(obAPI.normalizePath("/uno\\dos//tres/"), "uno/dos/tres", "normalizePath debe normalizar separadores");
        assertEqual(
            obAPI.resolvePath({ path: "nota.md", basePath: "carpeta" }),
            "carpeta/nota.md",
            "resolvePath debe resolver rutas relativas a la carpeta base",
        );
        assertEqual(
            obAPI.parsePath({ folder: "carpeta", name: "nota", extension: "md" }),
            "carpeta/nota.md",
            "parsePath debe construir la ruta normalizada",
        );

        let rejectedTraversal = false;
        try {
            obAPI.resolvePath({ path: "../../fuera" });
        } catch {
            rejectedTraversal = true;
        }
        assertEqual(rejectedTraversal, true, "resolvePath debe rechazar rutas que salen de la raíz");
        return "pass";
    }

    async function fileAndArgoContracts() {
        const testTp = createObAPITestTp({ level: "error", target: "console", duration: 0 });
        const obAPI = tp.user["tS-obAPI"](testTp);
        const Argo = tp.user["tS-Argo"](testTp);
        const scriptsFolder = tp.app.plugins.plugins["templater-obsidian"].settings.user_scripts_folder;
        const testsFolder = obAPI.resolvePath({ path: "../tests", basePath: scriptsFolder });
        const fixtureFolder = `${testsFolder}/fixtures`;
        const runsFolder = `${testsFolder}/runs`;
        const markdownSource = await obAPI.content({ path: `${fixtureFolder}/obapi-source.md` });
        const validDb = await Argo.read({ path: `${fixtureFolder}/argo-valid.json` });
        assertJsonEqual(validDb.clone(), { fixture: "argo-valid", items: [1, 2, 3] }, "Argo debe leer la fixture JSON válida");

        await obAPI.createFolder({ path: runsFolder });
        let runFolder;
        while (!runFolder) {
            const candidate = `${runsFolder}/${Date.now()}-${Math.random().toString(36).slice(2)}`;
            if (!obAPI.folder({ path: candidate }) && !obAPI.file({ path: candidate })) {
                await obAPI.createFolder({ path: candidate });
                runFolder = candidate;
            }
        }

        let testError;
        try {
            const markdownPath = `${runFolder}/source.md`;
            await obAPI.create({ path: markdownPath, data: markdownSource });
            assertEqual(await obAPI.content({ path: markdownPath }), markdownSource, "obAPI debe crear y leer una nota");

            const modifiedContent = `${markdownSource}\nContenido modificado.`;
            await obAPI.rewrite({ path: markdownPath, data: modifiedContent });
            assertEqual(await obAPI.content({ path: markdownPath }), modifiedContent, "obAPI debe modificar la nota");
            await obAPI.delete({ path: markdownPath });
            assertEqual(!obAPI.file({ path: markdownPath }), true, "obAPI debe eliminar la nota");

            const jsonPath = `${runFolder}/persist.json`;
            const db = await Argo.create({ path: jsonPath, data: { initial: true } });
            db.set("persisted", true);
            await db.write();
            assertEqual(await db.checkSync(), true, "Argo debe quedar sincronizado después de escribir");

            const rereadDb = await Argo.read({ path: jsonPath });
            assertJsonEqual(
                rereadDb.clone(),
                { initial: true, persisted: true },
                "Argo debe persistir y volver a leer los datos",
            );

            await captureConsole(async (calls) => {
                let parseError;
                try {
                    await Argo.read({ path: `${fixtureFolder}/argo-malformed.json` });
                } catch (error) {
                    parseError = error;
                }
                assertEqual(
                    parseError instanceof SyntaxError,
                    true,
                    "Argo debe propagar el error de parsing JSON",
                );
                assertEqual(
                    calls.some(({ args }) => String(args[0]).includes("no es un JSON válido")),
                    true,
                    "Argo debe notificar qué fixture JSON no es válida",
                );
            });
        } catch (error) {
            testError = error;
        }

        try {
            const files = app.vault.getFiles().filter((file) => file.path.startsWith(`${runFolder}/`));
            for (const file of files) { await app.vault.delete(file); }

            const folder = app.vault.getFolderByPath(runFolder);
            if (folder) { await app.vault.delete(folder, true); }
        } catch (cleanupError) {
            const errors = [testError, cleanupError].filter(Boolean);
            throw new AggregateError(errors, `No se pudo limpiar ${runFolder}.`);
        }

        if (testError) { throw testError; }
        return "pass";
    }

    async function wrapperConfigOrder() {
        const events = [];
        const result = {};
        const mockTp = {
            user: {
                "tS-config": () => ({
                    load: async () => {
                        events.push("config");
                        return tp.user["tS-configDefaults"]();
                    },
                }),
                "tS-obAPI": () => {
                    events.push("obAPI");
                    return result;
                },
                "tS-Argo": () => {
                    events.push("Argo");
                    return result;
                },
                "tS-SimpleTP": () => {
                    events.push("SimpleTP");
                    return {};
                },
            },
        };

        assertEqual(await tp.user.obAPI(mockTp), result, "obAPI debe devolver su dependencia");
        assertJsonEqual(events, ["config", "obAPI"], "obAPI debe cargar configuración antes de crear el servicio");

        events.length = 0;
        assertEqual(await tp.user.Argo(mockTp), result, "Argo debe devolver su dependencia");
        assertJsonEqual(events, ["config", "Argo"], "Argo debe cargar configuración antes de crear el servicio");

        events.length = 0;
        await tp.user.SimpleTP(mockTp);
        assertJsonEqual(events, ["config", "SimpleTP"], "SimpleTP debe cargar configuración antes de crear el servicio");
        return "pass";
    }

    async function schemaOrder() {
        const defaults = tp.user["tS-configDefaults"]();
        const schema = tp.user["tS-configWizardSchema"]();
        const expectedKeys = Object.keys(defaults).flatMap((key) =>
            key === "notification"
                ? Object.keys(defaults.notification).map((property) => `notification.${property}`)
                : [key],
        );

        assertJsonEqual(Object.keys(schema), expectedKeys, "El esquema debe seguir el orden y las claves de los defaults");
        return "pass";
    }

    async function manualNotice() {
        const { notify } = tp.user["tS-obAPI"](
            createObAPITestTp({ level: "info", target: "notice", duration: 1000 }),
        );
        notify({ message: "Prueba Templater-Suit: confirma que esta Notice aparece.", level: "info" });
        return "manual";
    }

    return {
        notificationFiltering,
        failAndAttempt,
        pathOperations,
        fileAndArgoContracts,
        wrapperConfigOrder,
        schemaOrder,
        manualNotice,
    };
};
