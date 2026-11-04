/**
 * @description Devuelve el esquema ordenado de preguntas del wizard de configuración.
 * @returns {Object} Definiciones y valores permitidos por propiedad.
 */
module.exports = function () {
    const levels = ["trace", "debug", "info", "warn", "error", "silent"];
    const targets = ["notice", "console"];

    return {
        abortOnCancel: {
            type: "select",
            label: "¿Abortar cuando se cancele un selector?",
            suggester: {
                options: ["No", "Sí"],
                values: [false, true],
            },
        },
        defaultSelectorLimit: {
            type: "number",
            label: "Límite predeterminado de selectores",
            minimum: 1,
        },
        defaultSelectorPlaceholder: {
            type: "string",
            label: "Placeholder predeterminado de selectores",
        },
        defaultDateFormat: {
            type: "string",
            label: "Formato predeterminado de fecha",
        },
        vasherPath: {
            type: "string",
            label: "Ruta predeterminada de Vasher",
        },
        "notification.level": {
            type: "select",
            section: "notification",
            property: "level",
            label: "Nivel mínimo de notificación",
            suggester: {
                options: levels,
                values: levels,
            },
        },
        "notification.target": {
            type: "select",
            section: "notification",
            property: "target",
            label: "Destino de notificación",
            suggester: {
                options: targets,
                values: targets,
            },
        },
        "notification.duration": {
            type: "number",
            section: "notification",
            property: "duration",
            label: "Duración de la Notice en milisegundos",
            minimum: 0,
        },
    };
};
