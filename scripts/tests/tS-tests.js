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
        throw new Error(
            `${message}: esperado ${expectedJson}, recibido ${actualJson}`,
        );
    }
};

const captureConsole = async (fn) => {
    const methods = ["trace", "debug", "log", "warn", "error"];
    const original = Object.fromEntries(
        methods.map((method) => [method, console[method]]),
    );
    const calls = [];

    try {
        for (const method of methods) {
            console[method] = (...args) => calls.push({ method, args });
        }
        return await fn(calls);
    } finally {
        for (const method of methods) {
            console[method] = original[method];
        }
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
        const mappedLevels = [
            { level: "trace", method: "trace" },
            { level: "debug", method: "debug" },
            { level: "info", method: "log" },
            { level: "warn", method: "warn" },
            { level: "error", method: "error" },
        ];
        const testTp = createObAPITestTp({ level: "trace", target: "console" });
        const { notify } = tp.user["tS-obAPI"](testTp);

        await captureConsole(async (calls) => {
            for (const { level, method } of mappedLevels) {
                const message = `mensaje ${level}`;
                notify({ message, level });
                const call = calls.at(-1);
                assertEqual(
                    call.method,
                    method,
                    `El nivel ${level} debe usar console.${method}`,
                );
                assertEqual(
                    call.args[0],
                    message,
                    `El nivel ${level} debe conservar su mensaje`,
                );
            }
        });

        await captureConsole(async (calls) => {
            const thresholdTp = createObAPITestTp({
                level: "warn",
                target: "console",
            });
            const thresholdNotify = tp.user["tS-obAPI"](thresholdTp).notify;
            thresholdNotify({ message: "filtrada", level: "info" });
            assertEqual(
                calls.length,
                0,
                "El nivel inferior al umbral no debe producir salida",
            );

            thresholdNotify({ message: "visible", level: "warn" });
            assertEqual(
                calls.length,
                1,
                "El nivel del umbral debe generar una llamada",
            );
            assertEqual(
                calls[0].method,
                "warn",
                "El nivel warn debe usar console.warn",
            );
            assertEqual(
                calls[0].args[0],
                "visible",
                "Debe conservarse el mensaje notificado",
            );

            const individualSilent = tp.user["tS-obAPI"](
                createObAPITestTp({ level: "trace", target: "console" }),
            ).notify;
            individualSilent({
                message: "silencio individual",
                level: "silent",
            });
            assertEqual(
                calls.length,
                1,
                "El nivel silent debe silenciar una notificación individual",
            );

            const globallySilent = tp.user["tS-obAPI"](
                createObAPITestTp({ level: "silent", target: "console" }),
            ).notify;
            globallySilent({ message: "silencio global", level: "error" });
            assertEqual(
                calls.length,
                1,
                "El umbral silent debe silenciar todas las notificaciones",
            );
        });

        const assertTypeError = (fn, message) => {
            let receivedError;
            try {
                fn();
            } catch (error) {
                receivedError = error;
            }
            assertEqual(receivedError instanceof TypeError, true, message);
        };

        const invalidInputNotify = tp.user["tS-obAPI"](
            createObAPITestTp({ level: "trace", target: "console" }),
        ).notify;
        assertTypeError(
            () => invalidInputNotify({ message: 42 }),
            "Un mensaje inválido debe rechazarse con TypeError",
        );
        assertTypeError(
            () => invalidInputNotify({ message: "nivel", level: "verbose" }),
            "Un nivel inválido debe rechazarse con TypeError",
        );
        assertTypeError(
            () =>
                tp.user["tS-obAPI"](
                    createObAPITestTp({ level: "trace", target: "invalid" }),
                ).notify({ message: "destino" }),
            "Un destino inválido debe rechazarse con TypeError",
        );
        assertTypeError(
            () =>
                tp.user["tS-obAPI"](
                    createObAPITestTp({
                        level: "trace",
                        target: "notice",
                        duration: -1,
                    }),
                ).notify({ message: "duración" }),
            "Una duración inválida para Notice debe rechazarse con TypeError",
        );

        await captureConsole(async () => {
            const originalNotice = globalThis.Notice;
            const notices = [];

            try {
                globalThis.Notice = function (message, duration) {
                    notices.push({ message, duration });
                };

                const noticeNotify = tp.user["tS-obAPI"](
                    createObAPITestTp({
                        level: "trace",
                        target: "notice",
                        duration: 1250,
                    }),
                ).notify;
                noticeNotify({ message: "Notice capturada", level: "info" });
                assertEqual(
                    notices.length,
                    1,
                    "El destino notice debe seleccionar Notice",
                );
                assertJsonEqual(
                    notices[0],
                    { message: "Notice capturada", duration: 1250 },
                    "Notice debe recibir el mensaje y duración configurados",
                );
            } finally {
                globalThis.Notice = originalNotice;
            }
        });
        return "pass";
    }

    async function failBehavior() {
        const silentTp = createObAPITestTp({
            level: "silent",
            target: "console",
        });
        const { fail } = tp.user["tS-obAPI"](silentTp);
        const expectedCause = new Error("causa esperada");
        let receivedError;

        try {
            fail({ message: "fallo esperado", cause: expectedCause });
        } catch (error) {
            receivedError = error;
        }
        assertEqual(
            receivedError,
            expectedCause,
            "fail debe propagar la causa aunque la notificación esté silenciada",
        );

        receivedError = undefined;
        try {
            fail({ message: "fallo sin causa" });
        } catch (error) {
            receivedError = error;
        }
        assertEqual(
            receivedError instanceof Error,
            true,
            "fail debe crear un error cuando no recibe causa",
        );
        assertEqual(
            receivedError.message,
            "fallo sin causa",
            "fail debe usar el mensaje recibido en el error creado",
        );
        return "pass";
    }

    async function attemptBehavior() {
        const attemptTp = createObAPITestTp({
            level: "trace",
            target: "console",
        });
        const { attempt } = tp.user["tS-obAPI"](attemptTp);
        let receivedError;

        await captureConsole(async (calls) => {
            assertEqual(
                await attempt({ fn: async () => "éxito" }),
                "éxito",
                "attempt debe conservar el éxito",
            );
            assertEqual(
                calls.length,
                0,
                "attempt exitoso no debe notificar un fallo",
            );

            assertEqual(
                await attempt({
                    fn: async () => {
                        throw new Error("inicial");
                    },
                    fallback: async () => "fallback",
                }),
                "fallback",
                "attempt debe devolver el fallback",
            );
            assertEqual(
                calls.length,
                0,
                "attempt recuperado por fallback no debe notificar el error inicial",
            );

            const originalError = new Error("fallo sin fallback");
            receivedError = undefined;
            try {
                await attempt({
                    fn: async () => {
                        throw originalError;
                    },
                    message: "fallo sin fallback",
                });
            } catch (error) {
                receivedError = error;
            }
            assertEqual(
                receivedError,
                originalError,
                "attempt sin fallback debe propagar el error original",
            );
            assertEqual(
                calls.length,
                1,
                "attempt sin fallback debe emitir una sola notificación final",
            );

            const fallbackError = new Error("fallo del fallback");
            receivedError = undefined;
            try {
                await attempt({
                    fn: async () => {
                        throw new Error("fallo inicial");
                    },
                    fallback: async () => {
                        throw fallbackError;
                    },
                    message: "fallback fallido",
                });
            } catch (error) {
                receivedError = error;
            }
            assertEqual(
                receivedError,
                fallbackError,
                "attempt debe propagar el error final del fallback",
            );
            assertJsonEqual(
                calls.map(({ method, args }) => ({ method, message: args[0] })),
                [
                    { method: "error", message: "fallo sin fallback" },
                    { method: "error", message: "fallback fallido" },
                ],
                "attempt debe notificar solo el fallo final de cada operación",
            );
        });
        return "pass";
    }

    async function pathOperations() {
        const obAPI = tp.user["tS-obAPI"](
            createObAPITestTp({ level: "silent" }),
        );

        assertEqual(
            obAPI.normalizePath("uno\\dos/tres"),
            "uno/dos/tres",
            "normalizePath debe normalizar separadores mixtos",
        );
        assertEqual(
            obAPI.normalizePath("uno//dos///tres"),
            "uno/dos/tres",
            "normalizePath debe colapsar separadores repetidos",
        );
        assertEqual(
            obAPI.resolvePath({ path: "nota.md", basePath: "carpeta" }),
            "carpeta/nota.md",
            "resolvePath debe resolver rutas relativas a la carpeta base",
        );
        assertEqual(
            obAPI.parsePath({
                folder: "carpeta",
                name: "nota",
                extension: "md",
            }),
            "carpeta/nota.md",
            "parsePath debe construir la ruta normalizada",
        );

        let rejectedTraversal = false;
        try {
            obAPI.resolvePath({ path: "../../fuera" });
        } catch {
            rejectedTraversal = true;
        }
        assertEqual(
            rejectedTraversal,
            true,
            "resolvePath debe rechazar rutas que salen de la raíz",
        );

        const originalAppDescriptor = Object.getOwnPropertyDescriptor(
            globalThis,
            "app",
        );
        const existingFile = { path: "documentos/informe.md" };
        const operations = [];
        const fakeApp = {
            vault: {
                getFileByPath: (path) =>
                    path === existingFile.path ? existingFile : null,
                getFolderByPath: (path) =>
                    path === "documentos" ? { path } : null,
                getRoot: () => ({ path: "" }),
                createFolder: async (path) =>
                    operations.push({ method: "createFolder", path }),
                create: async (path, data, options) => {
                    operations.push({ method: "create", path, data, options });
                    return { path };
                },
                modify: async (file, data, options) => {
                    operations.push({
                        method: "modify",
                        path: file.path,
                        data,
                        options,
                    });
                    return file;
                },
            },
            fileManager: {},
        };

        let fileObAPI;
        try {
            globalThis.app = fakeApp;
            fileObAPI = tp.user["tS-obAPI"](
                createObAPITestTp({ level: "silent" }),
            );
        } finally {
            if (originalAppDescriptor) {
                Object.defineProperty(globalThis, "app", originalAppDescriptor);
            } else {
                delete globalThis.app;
            }
        }

        await fileObAPI.create({
            path: "documentos/informe.md",
            data: "contenido actualizado",
            overwrite: true,
        });
        assertJsonEqual(
            operations,
            [
                {
                    method: "modify",
                    path: "documentos/informe.md",
                    data: "contenido actualizado",
                    options: {},
                },
            ],
            "overwrite debe modificar la colisión en su ruta original",
        );

        operations.length = 0;
        const incrementedFile = await fileObAPI.create({
            path: "documentos/informe.md",
            data: "nuevo contenido",
            increment: true,
        });
        assertEqual(
            incrementedFile.path,
            "documentos/informe (1).md",
            "increment debe elegir una ruta numerada disponible",
        );
        assertJsonEqual(
            operations,
            [
                {
                    method: "create",
                    path: "documentos/informe (1).md",
                    data: "nuevo contenido",
                    options: {},
                },
            ],
            "increment debe crear el archivo en la ruta alternativa",
        );

        const operationsBeforeInvalidOptions = operations.length;
        let collisionOptionsRejected = false;
        try {
            await fileObAPI.create({
                path: "documentos/informe.md",
                data: "no debe operarse",
                overwrite: true,
                increment: true,
            });
        } catch {
            collisionOptionsRejected = true;
        }
        assertEqual(
            collisionOptionsRejected,
            true,
            "overwrite e increment simultáneos deben rechazarse",
        );
        assertEqual(
            operations.length,
            operationsBeforeInvalidOptions,
            "las opciones incompatibles deben rechazarse antes de operar",
        );
        return "pass";
    }

    async function fileAndArgoContracts() {
        const disk = new Map([
            ["valid.json", '{"fixture":"argo-valid","items":[1,2,3]}'],
            ["malformed.json", '{"fixture":"argo-malformed",]'],
        ]);
        const testTp = {
            user: {
                "tS-obAPI": () => ({
                    content: async ({ path }) => disk.get(path),
                    rewrite: async ({ path, data }) => disk.set(path, data),
                    create: async ({ path, data }) => disk.set(path, data),
                    file: ({ path }) => (disk.has(path) ? { path } : null),
                    resolvePath: ({ path = "" }) => path,
                    pathInfo: (path = "") => {
                        const fileName = path.slice(path.lastIndexOf("/") + 1);
                        const extensionIndex = fileName.lastIndexOf(".");
                        return {
                            extension:
                                extensionIndex > 0
                                    ? fileName.slice(extensionIndex + 1)
                                    : "",
                        };
                    },
                    requirePath: (path) => path,
                    notify: () => {},
                    fail: ({ message, cause } = {}) => {
                        throw cause ?? new Error(message);
                    },
                }),
            },
        };
        const Argo = tp.user["tS-Argo"](testTp);

        const validDb = await Argo.read({ path: "valid.json" });
        assertJsonEqual(
            validDb.clone(),
            { fixture: "argo-valid", items: [1, 2, 3] },
            "Argo debe exponer el JSON válido parseado",
        );

        let parseError;
        try {
            await Argo.read({ path: "malformed.json" });
        } catch (error) {
            parseError = error;
        }
        assertEqual(
            parseError instanceof SyntaxError,
            true,
            "Argo debe propagar el SyntaxError del parser",
        );

        await Argo.create({ path: "serialized.json", data: { saved: true } });
        assertEqual(
            disk.get("serialized.json"),
            JSON.stringify({ saved: true }, null, 2),
            "Argo debe serializar el valor con el formato esperado",
        );

        const objectDb = new Argo({
            path: "object.json",
            data: { existing: 1 },
        });
        let duplicateRejected = false;
        try {
            objectDb.add("existing", 2);
        } catch {
            duplicateRejected = true;
        }
        assertEqual(
            duplicateRejected,
            true,
            "Argo debe rechazar una clave duplicada en un objeto",
        );
        objectDb.set("added", 2).set("existing", 3);
        assertJsonEqual(
            objectDb.clone(),
            { existing: 3, added: 2 },
            "set debe añadir y actualizar propiedades de objeto",
        );
        objectDb.delete("added");
        assertJsonEqual(
            objectDb.clone(),
            { existing: 3 },
            "delete debe eliminar una propiedad de objeto",
        );

        const arrayDb = new Argo({
            path: "array.json",
            data: ["first", "second"],
        });
        arrayDb.set(1, "updated");
        assertJsonEqual(
            arrayDb.clone(),
            ["first", "updated"],
            "set debe modificar un índice admitido de array",
        );
        let invalidIndexRejected = false;
        try {
            arrayDb.set(3, "invalid");
        } catch {
            invalidIndexRejected = true;
        }
        assertEqual(
            invalidIndexRejected,
            true,
            "set debe rechazar un índice inválido de array",
        );
        arrayDb.delete(0);
        assertJsonEqual(
            arrayDb.clone(),
            ["updated"],
            "delete debe eliminar un elemento de array",
        );

        validDb.set("checked", true);
        assertEqual(
            await validDb.checkSync(),
            false,
            "checkSync debe detectar cambios aún no escritos",
        );
        await validDb.write();
        assertEqual(
            await validDb.checkSync(),
            true,
            "checkSync debe reconocer el estado después de escribir",
        );
        return "pass";
    }

    return {
        notificationFiltering,
        failBehavior,
        attemptFallbacks: attemptBehavior,
        pathOperations,
        fileAndArgoContracts,
        ...tp.user["tS-config-tests"](tp),
        ...tp.user["tS-SimpleTP-tests"](tp),
        ...tp.user["tS-Vasher-tests"](tp),
    };
};
