/**
 * @description Casos de regresión para los contratos de Argo.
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

module.exports = function (tp) {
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

    return { fileAndArgoContracts };
};
