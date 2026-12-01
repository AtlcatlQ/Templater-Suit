/**
 * @description Casos de regresión para la sincronización de variables de Vasher.
 * @param {Object} tp - Instancia de Templater.
 * @returns {Object<Function>} Casos ordenados y nombrados para el coordinador.
 */

const assertEqual = (actual, expected, message) => {
    if (!Object.is(actual, expected)) {
        throw new Error(`${message}: esperado ${expected}, recibido ${actual}`);
    }
};

const assertJsonEqual = (actual, expected, message) => {
    assertEqual(JSON.stringify(actual), JSON.stringify(expected), message);
};

module.exports = function (tp) {
    async function vasherSynchronization() {
        const files = [
            { path: "variables.json", extension: "json" },
            { path: "variables.JSON", extension: "JSON" },
            { path: "notes.md", extension: "md" },
        ];
        const selectedFile = files[0];

        const runVasher = async ({ reads, storageEntries = [] }) => {
            const storage = new Map(storageEntries);
            const selectorCalls = [];
            const updates = [];
            const saves = [];
            const notifications = [];
            const config = { vasherPath: "configured.json" };
            const mockTp = Object.create(tp);
            mockTp.app = { vault: { getFiles: () => files } };
            mockTp.user = Object.create(tp.user);
            mockTp.user["tS-config"] = () => ({
                load: async () => config,
                update: async (patch) => updates.push(patch),
            });
            mockTp.user.SimpleTP = () => ({
                pickFileBy: async (options) => {
                    selectorCalls.push(options);
                    return selectedFile;
                },
            });
            mockTp.user.obAPI = () => ({
                fail: ({ message, cause } = {}) => {
                    throw cause ?? new Error(message);
                },
                load: (key) => storage.get(key) ?? null,
                save: (key, value) => {
                    saves.push([key, value]);
                    if (value === null) {
                        storage.delete(key);
                    } else {
                        storage.set(key, value);
                    }
                },
                notify: (notification) => notifications.push(notification),
            });
            mockTp.user.Argo = () => ({
                read: async ({ path }) => {
                    const data = reads[path];
                    if (data instanceof Error) {
                        throw data;
                    }
                    if (!Object.hasOwn(reads, path)) {
                        throw new Error(`Unexpected path: ${path}`);
                    }
                    return { clone: () => structuredClone(data) };
                },
            });

            const originalTable = Object.getOwnPropertyDescriptor(
                console,
                "table",
            );
            let error;
            try {
                console.table = () => {};
                await tp.user.Vasher(mockTp);
            } catch (caught) {
                error = caught;
            } finally {
                if (originalTable) {
                    Object.defineProperty(console, "table", originalTable);
                } else {
                    delete console.table;
                }
            }
            return {
                error,
                selectorCalls,
                updates,
                saves,
                storage,
                notifications,
            };
        };

        const previousKeys = ["REMOVED", "UPDATED", "SAME"];
        const synced = await runVasher({
            reads: {
                "configured.json": new Error("configured path unreadable"),
                "variables.json": {
                    NEW: "new",
                    UPDATED: "fresh",
                    SAME: { nested: true },
                },
            },
            storageEntries: [
                ["NIGHT_BLOOD", previousKeys],
                ["REMOVED", "old"],
                ["UPDATED", "stale"],
                ["SAME", { nested: true }],
            ],
        });
        assertEqual(
            synced.error,
            undefined,
            "Vasher debe sincronizar el archivo alternativo válido",
        );
        assertEqual(
            synced.selectorCalls.length,
            1,
            "un path configurado fallido debe abrir el selector una vez",
        );
        const request = synced.selectorCalls[0];
        assertJsonEqual(
            request.items.filter(request.filter).map(({ path }) => path),
            ["variables.json", "variables.JSON"],
            "el selector debe recibir el filtro de archivos JSON",
        );
        assertEqual(
            request.placeholder,
            "Selecciona el JSON de variables...",
            "el selector debe recibir el propósito de la selección",
        );
        assertJsonEqual(
            synced.updates,
            [{ vasherPath: selectedFile.path }],
            "Vasher debe guardar la ruta elegida en la configuración",
        );
        assertJsonEqual(
            synced.saves,
            [
                ["REMOVED", null],
                ["NEW", "new"],
                ["UPDATED", "fresh"],
                ["NIGHT_BLOOD", ["NEW", "UPDATED", "SAME"]],
            ],
            "Vasher debe quitar, añadir, actualizar y registrar claves sin volver a guardar valores iguales",
        );
        assertEqual(
            synced.saves.some(([key]) => key === "SAME"),
            false,
            "un valor equivalente no debe volver a guardarse",
        );
        assertEqual(
            synced.storage.has("REMOVED"),
            false,
            "la clave ausente debe quedar eliminada del almacenamiento",
        );
        assertJsonEqual(
            synced.storage.get("NIGHT_BLOOD"),
            ["NEW", "UPDATED", "SAME"],
            "el registro almacenado debe contener las claves sincronizadas",
        );
        assertJsonEqual(
            synced.notifications,
            [{ message: "Vasher: Variables de Entorno actualizadas." }],
            "una sincronización válida debe notificar su resultado",
        );

        const selectedReadError = new Error("selected file read failed");
        const failedRead = await runVasher({
            reads: {
                "configured.json": new Error("configured path unreadable"),
                "variables.json": selectedReadError,
            },
        });
        assertEqual(
            failedRead.error,
            selectedReadError,
            "Vasher debe propagar el error al leer el archivo elegido",
        );
        assertEqual(
            failedRead.selectorCalls.length,
            1,
            "un error del archivo elegido no debe abrir otra selección",
        );
        assertEqual(
            failedRead.updates.length + failedRead.saves.length,
            0,
            "un error de lectura no debe cambiar configuración ni almacenamiento",
        );

        const invalidMap = await runVasher({
            reads: {
                "configured.json": new Error("configured path unreadable"),
                "variables.json": ["not", "a map"],
            },
        });
        assertEqual(
            invalidMap.error instanceof Error,
            true,
            "un archivo elegido que no sea un mapa debe producir un error propio",
        );
        assertEqual(
            invalidMap.error.message.includes(
                "no contiene un objeto JSON válido",
            ),
            true,
            "el error debe identificar el contenido seleccionado inválido",
        );
        assertEqual(
            invalidMap.updates.length + invalidMap.saves.length,
            0,
            "un contenido seleccionado inválido no debe persistirse",
        );

        const reserved = await runVasher({
            reads: { "configured.json": { NIGHT_BLOOD: ["reserved"] } },
            storageEntries: [["EXISTING", "unchanged"]],
        });
        assertEqual(
            reserved.error instanceof Error,
            true,
            "Vasher debe fallar ante una clave reservada",
        );
        assertEqual(
            reserved.error.message.includes("NIGHT_BLOOD"),
            true,
            "Vasher debe rechazar la clave reservada",
        );
        assertEqual(
            reserved.saves.length,
            0,
            "la clave reservada no debe cambiar el almacenamiento",
        );
        assertEqual(
            reserved.storage.get("EXISTING"),
            "unchanged",
            "los valores existentes deben permanecer sin cambios",
        );
        return "pass";
    }

    return { vasherSynchronization };
};
