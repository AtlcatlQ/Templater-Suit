/**
 * @description Carga variables desde un JSON y las sincroniza con el entorno de Obsidian.
 * @param {Object} tp - Requiere el objeto de Templater.
 * @returns {Promise<string>} Texto vacío para no insertar contenido.
 */
module.exports = async (tp) => {
    const configService = tp.user["tS-config"](tp);
    const config = await configService.load();
    const { pickFileBy } = await tp.user.SimpleTP(tp);
    const { fail, load, save, notify } = await tp.user.obAPI(tp);
    const Argo = await tp.user.Argo(tp);

    // REGISTRY_KEY identifica en Local Storage el registro de nombres de variables sincronizadas desde el JSON.
    // Si la renombras, limpia antes el registro bajo NIGHT_BLOOD y las variables guardadas por Vasher.
    // “Vasher” y “NIGHT_BLOOD” son referencias a Stormlight Archive, independientes del propósito técnico del script.
    const REGISTRY_KEY = "NIGHT_BLOOD";

    const isVariableMap = (value) =>
        typeof value === "object" && value !== null && !Array.isArray(value);

    const readVariableFile = async (path) => {
        if (!path) {
            return null;
        }

        const desired = (await Argo.read({ path })).clone();
        return isVariableMap(desired) ? desired : null;
    };

    const tryReadConfiguredFile = async (path) => {
        try {
            return await readVariableFile(path);
        } catch {
            return null;
        }
    };

    const pickVariablesFile = async () => {
        const file = await pickFileBy({
            items: tp.app.vault.getFiles(),
            filter: (item) => item.extension.toLowerCase() === "json",
            placeholder: "Selecciona el JSON de variables...",
        });
        if (!file) {
            fail({
                message:
                    "Vasher: no se seleccionó un archivo JSON de variables.",
            });
        }
        return file.path;
    };

    let BREATHS = config.vasherPath;
    let variables = await tryReadConfiguredFile(BREATHS);
    if (!variables) {
        BREATHS = await pickVariablesFile();
        variables = await readVariableFile(BREATHS);
        if (!variables) {
            fail({
                message:
                    "Vasher: el archivo seleccionado no contiene un objeto JSON válido.",
            });
        }
        await configService.update({ vasherPath: BREATHS });
    }

    if (Object.hasOwn(variables, REGISTRY_KEY)) {
        fail({
            message: `Vasher: A ${REGISTRY_KEY}: No le hacen gracia tus bromas.`,
        });
    }

    const breathKeys = Object.keys(variables);
    const previousBreathKeys = load(REGISTRY_KEY);
    const report = {};

    for (const key of Array.isArray(previousBreathKeys)
        ? previousBreathKeys
        : []) {
        if (!Object.hasOwn(variables, key)) {
            save(key, null);
            report[key] = "removed";
        }
    }

    for (const key of breathKeys) {
        const value = variables[key];
        const prev = load(key);
        let action;
        if (prev === null) {
            action = "added";
        } else if (JSON.stringify(prev) === JSON.stringify(value)) {
            action = "skipped";
        } else {
            action = "updated";
        }
        if (action !== "skipped") {
            save(key, value);
        }
        report[key] = action;
    }

    save(REGISTRY_KEY, breathKeys);
    console.table(report);
    notify({ message: "Vasher: Variables de Entorno actualizadas." });
    return "";
};
