/*
 * @description Configuración Efectiva de Templater-Suit.
 * @param {Object} tp - El objeto de Templater.
 * @returns {Object} La configuración resuelta.
 */

module.exports = (tp) =>
    tp.config.TemplaterSuit ?? tp.user["tS-configDefaults"]();
