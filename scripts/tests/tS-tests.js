/**
 * @description Reúne las suites de regresión para el coordinador.
 * @param {Object} tp - Instancia de Templater.
 * @returns {Object<Function>} Casos ordenados y nombrados para el coordinador.
 */

module.exports = function (tp) {
    return {
        ...tp.user["tS-obAPI-tests"](tp),
        ...tp.user["tS-Argo-tests"](tp),
        ...tp.user["tS-config-tests"](tp),
        ...tp.user["tS-SimpleTP-tests"](tp),
        ...tp.user["tS-Vasher-tests"](tp),
    };
};
