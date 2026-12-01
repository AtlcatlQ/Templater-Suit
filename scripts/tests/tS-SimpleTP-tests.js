/**
 * @description Casos de regresión para las transformaciones de fecha de SimpleTP.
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
    async function dateTransformations() {
        const fixedNow = "2025-06-07";
        const originalMoment = Object.getOwnPropertyDescriptor(
            globalThis,
            "moment",
        );
        const originalDateNow = Object.getOwnPropertyDescriptor(tp.date, "now");
        const dateNowCalls = [];
        const mockMoment = (from) => ({
            offset: "",
            add(amount, unit) {
                this.offset = `${amount} ${unit}`;
                return this;
            },
            format(pattern) {
                return [from || fixedNow, this.offset, pattern]
                    .filter(Boolean)
                    .join("|");
            },
        });

        try {
            Object.defineProperty(globalThis, "moment", {
                configurable: true,
                writable: true,
                value: mockMoment,
            });
            Object.defineProperty(tp.date, "now", {
                configurable: true,
                writable: true,
                value: (...args) => {
                    dateNowCalls.push(args);
                    return "offset-result";
                },
            });
            const { defaultDateFormat } = await tp.user["tS-config"](tp).load();
            const simpleTP = await tp.user.SimpleTP(tp);
            const from = "2024-04-05";

            assertEqual(
                simpleTP.quarter(from),
                `${from}|YYYY-[Q]Q`,
                "quarter debe aplicar el formato trimestral",
            );
            assertEqual(
                simpleTP.week(from),
                `${from}|GGGG-[W]WW`,
                "week debe aplicar el formato semanal",
            );
            assertEqual(
                simpleTP.date(),
                `${fixedNow}|${defaultDateFormat}`,
                "date debe usar el formato configurado y la fecha actual controlada",
            );
            assertEqual(
                simpleTP.yesterday(from),
                `${from}|-1 day|YYYY-MM-DD`,
                "yesterday debe desplazar un día hacia atrás",
            );
            assertEqual(
                simpleTP.tomorrow(from),
                `${from}|1 day|YYYY-MM-DD`,
                "tomorrow debe desplazar un día hacia adelante",
            );
            assertEqual(
                simpleTP.datetime(from),
                `${from}|YYYY-MM-DD[T]HH:mm`,
                "datetime debe incluir fecha y hora",
            );
            assertEqual(
                simpleTP.time("13:45"),
                "13:45|HH:mm",
                "time debe aplicar el formato de hora",
            );

            const offsetOptions = {
                from,
                duration: 3,
                fromFormat: "YYYY-MM-DD",
                deliver: "DD/MM/YYYY",
            };
            assertEqual(
                simpleTP.offset(offsetOptions),
                "offset-result",
                "offset debe devolver el resultado de Templater",
            );
            assertEqual(
                JSON.stringify(dateNowCalls),
                JSON.stringify([["DD/MM/YYYY", 3, from, "YYYY-MM-DD"]]),
                "offset debe reenviar sus argumentos a tp.date.now",
            );
        } finally {
            if (originalMoment) {
                Object.defineProperty(globalThis, "moment", originalMoment);
            } else {
                delete globalThis.moment;
            }
            if (originalDateNow) {
                Object.defineProperty(tp.date, "now", originalDateNow);
            } else {
                delete tp.date.now;
            }
        }

        return "pass";
    }

    async function selectorPreparation() {
        const config = {
            abortOnCancel: true,
            defaultSelectorPlaceholder: "Desde configuración",
            defaultSelectorLimit: 6,
        };
        const folders = [{ path: "folder" }];
        const files = [
            { path: "keep.md", label: "Conservar" },
            { path: "skip.md", label: "Omitir" },
        ];
        const notes = [{ path: "note.md" }];
        const singleCalls = [];
        const multiCalls = [];
        const singleResults = [
            "explicit",
            "default",
            folders[0],
            files[0],
            notes[0],
            new Error("cancelled"),
        ];
        const multiResults = [
            ["explicit multi"],
            ["default multi"],
            files[0],
            new Error("selector error"),
        ];
        const select = async (calls, results, args) => {
            calls.push(args);
            const result = results.shift();
            if (result instanceof Error) {
                throw result;
            }
            return result;
        };
        const attempt = async ({ fn, fallback }) => {
            try {
                return await fn();
            } catch (error) {
                if (typeof fallback === "function") {
                    return fallback();
                }
                throw error;
            }
        };
        const mockTp = Object.create(tp);
        mockTp.user = Object.create(tp.user);
        mockTp.user["tS-config"] = () => ({ load: async () => config });
        mockTp.user["tS-resolveConfig"] = () => config;
        mockTp.user["tS-obAPI"] = () => ({
            attempt,
            fail: (options) => {
                throw options.cause ?? new Error(options.message);
            },
        });
        mockTp.system = {
            suggester: (...args) => select(singleCalls, singleResults, args),
            multi_suggester: (...args) =>
                select(multiCalls, multiResults, args),
        };
        mockTp.app = {
            vault: {
                getAllFolders: () => folders,
                getFiles: () => files,
                getMarkdownFiles: () => notes,
            },
        };

        const simpleTP = await tp.user.SimpleTP(mockTp);
        const explicitItem = { id: "explicit" };
        assertEqual(
            await simpleTP.suggester({
                options: ["Explícito"],
                values: [explicitItem],
                abortOnCancel: false,
                placeholder: "Selector explícito",
                limit: 2,
                initial: explicitItem,
            }),
            "explicit",
            "suggester debe propagar el resultado controlado",
        );
        assertJsonEqual(
            singleCalls[0],
            [
                ["Explícito"],
                [explicitItem],
                false,
                "Selector explícito",
                2,
                explicitItem,
            ],
            "suggester debe reenviar sus opciones explícitas",
        );

        assertEqual(
            await simpleTP.suggester(),
            "default",
            "suggester debe propagar el resultado del selector",
        );
        assertJsonEqual(
            singleCalls[1],
            [
                [],
                [],
                true,
                config.defaultSelectorPlaceholder,
                config.defaultSelectorLimit,
                undefined,
            ],
            "suggester debe aplicar los defaults configurados",
        );

        assertJsonEqual(
            await simpleTP.multi({
                options: ["Múltiple"],
                values: [explicitItem],
                abortOnCancel: false,
                placeholder: "Múltiple explícito",
                limit: 2,
            }),
            ["explicit multi"],
            "multi debe propagar los valores seleccionados",
        );
        assertJsonEqual(
            multiCalls[0],
            [
                ["Múltiple"],
                [explicitItem],
                false,
                "Múltiple explícito",
                2,
                undefined,
            ],
            "multi debe reenviar sus opciones explícitas",
        );
        assertJsonEqual(
            await simpleTP.multi(),
            ["default multi"],
            "multi debe propagar el resultado del selector",
        );
        assertJsonEqual(
            multiCalls[1],
            [
                [],
                [],
                true,
                config.defaultSelectorPlaceholder,
                config.defaultSelectorLimit,
                undefined,
            ],
            "multi debe aplicar los defaults configurados",
        );

        assertEqual(
            await simpleTP.pickFolder(),
            folders[0],
            "pickFolder debe propagar la selección",
        );
        assertJsonEqual(
            singleCalls[2],
            [
                ["folder"],
                folders,
                true,
                "Selecciona una carpeta...",
                6,
                undefined,
            ],
            "pickFolder debe preparar carpetas y opciones configuradas",
        );
        assertEqual(
            await simpleTP.pickFile(),
            files[0],
            "pickFile debe propagar la selección",
        );
        assertJsonEqual(
            singleCalls[3],
            [
                ["keep.md", "skip.md"],
                files,
                true,
                "Selecciona un archivo...",
                6,
                undefined,
            ],
            "pickFile debe preparar archivos y opciones configuradas",
        );
        assertEqual(
            await simpleTP.pickNote(),
            notes[0],
            "pickNote debe propagar la selección",
        );
        assertJsonEqual(
            singleCalls[4],
            [["note.md"], notes, true, "Selecciona una nota...", 6, undefined],
            "pickNote debe preparar notas y opciones configuradas",
        );

        assertEqual(
            await simpleTP.pickFileBy({
                items: files,
                filter: (file) => file.path.startsWith("keep"),
                labels: (file) => file.label,
                multiple: true,
                abortOnCancel: false,
                placeholder: "Filtrados",
                limit: 3,
            }),
            files[0],
            "pickFileBy debe devolver la selección múltiple controlada",
        );
        assertJsonEqual(
            multiCalls[2],
            [["Conservar"], [files[0]], false, "Filtrados", 3, undefined],
            "pickFileBy debe filtrar y mantener la correspondencia de etiquetas y valores en modo múltiple",
        );

        assertEqual(
            await simpleTP.suggester({
                fallback: async () => "fallback cancelación",
            }),
            "fallback cancelación",
            "suggester debe usar su fallback ante cancelación",
        );
        assertEqual(
            await simpleTP.multi({ fallback: async () => "fallback error" }),
            "fallback error",
            "multi debe usar su fallback ante error",
        );
        return "pass";
    }

    return { dateTransformations, selectorPreparation };
};
