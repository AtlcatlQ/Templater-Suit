/**
 * @description Devuelve los valores predeterminados de Templater-Suit.
 * @returns {Object} Configuración predeterminada congelada.
 */

module.exports = function () {
    const defaults = {
        abortOnCancel: false,
        defaultSelectorLimit: 10,
        defaultSelectorPlaceholder: "Select option...",
        defaultDateFormat: "YYYY-MM-DD",
        vasherPath: "",
        notification: {
            level: "info",
            target: "notice",
            duration: 5000,
        },
    };

    Object.freeze(defaults.notification);
    return Object.freeze(defaults);
};
