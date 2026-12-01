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

module.exports = function (tp) {
    async function dateTransformations() {
        const fixedNow = "2025-06-07";
        const originalMoment = Object.getOwnPropertyDescriptor(globalThis, "moment");
        const originalDateNow = Object.getOwnPropertyDescriptor(tp.date, "now");
        const dateNowCalls = [];
        const mockMoment = (from) => ({
            offset: "",
            add(amount, unit) {
                this.offset = `${amount} ${unit}`;
                return this;
            },
            format(pattern) {
                return [from || fixedNow, this.offset, pattern].filter(Boolean).join("|");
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

            assertEqual(simpleTP.quarter(from), `${from}|YYYY-[Q]Q`, "quarter debe aplicar el formato trimestral");
            assertEqual(simpleTP.week(from), `${from}|GGGG-[W]WW`, "week debe aplicar el formato semanal");
            assertEqual(simpleTP.date(), `${fixedNow}|${defaultDateFormat}`, "date debe usar el formato configurado y la fecha actual controlada");
            assertEqual(simpleTP.yesterday(from), `${from}|-1 day|YYYY-MM-DD`, "yesterday debe desplazar un día hacia atrás");
            assertEqual(simpleTP.tomorrow(from), `${from}|1 day|YYYY-MM-DD`, "tomorrow debe desplazar un día hacia adelante");
            assertEqual(simpleTP.datetime(from), `${from}|YYYY-MM-DD[T]HH:mm`, "datetime debe incluir fecha y hora");
            assertEqual(simpleTP.time("13:45"), "13:45|HH:mm", "time debe aplicar el formato de hora");

            const offsetOptions = {
                from,
                duration: 3,
                fromFormat: "YYYY-MM-DD",
                deliver: "DD/MM/YYYY",
            };
            assertEqual(simpleTP.offset(offsetOptions), "offset-result", "offset debe devolver el resultado de Templater");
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

    return { dateTransformations };
};
