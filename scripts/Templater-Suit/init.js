/**
 * @description Inicializa o reemplaza la configuración de Templater-Suit.
 * @param {Object} tp - Objeto de Templater.
 */
module.exports = async function (tp) {
    const config = tp.user["tS-config"](tp);
    let wizardResult;

    if (config.exists()) {
        await config.load();
        const { confirm } = tp.user["tS-SimpleTP"](tp);
        const confirmed = await confirm({
            placeholder: "Ya existe una configuración. ¿Deseas reemplazarla?",
        });
        if (confirmed !== true) {
            return "";
        }
        wizardResult = await config.wizard({ force: true });
    } else {
        wizardResult = await config.wizard();
    }

    if (!wizardResult) {
        return "";
    }

    const { notify } = await tp.user.obAPI(tp);
    notify({ message: "Configuración de Templater-Suit guardada." });
    return "";
};
