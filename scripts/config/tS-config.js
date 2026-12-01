/**
 * @description Servicio de configuración de Templater-Suit.
 * @param {Object} tp - Objeto de Templater.
 * @returns {Object} API de configuración.
 */
module.exports = function (tp) {
    const Argo = tp.user["tS-Argo"](tp);
    const { confirm, prompt, suggester } = tp.user["tS-SimpleTP"](tp);
    const { notify, fail } = tp.user["tS-obAPI"](tp);
    const getDefaults = tp.user["tS-configDefaults"];
    const questions = tp.user["tS-configWizardSchema"]();
    const path = `${tp.app.plugins.plugins["templater-obsidian"].settings.user_scripts_folder}/Templater-Suit/config.json`;

    const isObject = (value) =>
        typeof value === "object" && value !== null && !Array.isArray(value);

    const getOption = (config, key, definition) =>
        definition.section
            ? config[definition.section][definition.property]
            : config[key];

    const setOption = (config, key, definition, value) => {
        if (definition.section) {
            config[definition.section][definition.property] = value;
        } else {
            config[key] = value;
        }
    };

    const notifyInvalid = (key) =>
        notify({
            message: `Configuración de Templater-Suit: "${key}" no es válida; se usará su valor predeterminado.`,
            level: "warn",
            target: "notice",
            duration: 5000,
        });

    const validateOption = (definition, value) => {
        if (definition.suggester) {
            return definition.suggester.values.includes(value) ? value : null;
        }
        if (definition.type === "string") {
            return typeof value === "string" ? value : null;
        }
        if (definition.type === "number") {
            return Number.isSafeInteger(value) && value >= definition.minimum
                ? value
                : null;
        }
        return null;
    };

    const prepareSnapshot = (configured, defaultConfig) => {
        const notificationValue = Object.hasOwn(configured, "notification")
            ? configured.notification
            : defaultConfig.notification;
        let notification;

        if (!isObject(notificationValue)) {
            notification = { ...defaultConfig.notification };
            notifyInvalid("notification");
        } else {
            notification = {
                ...defaultConfig.notification,
                ...notificationValue,
            };
        }

        const snapshot = {
            ...defaultConfig,
            ...configured,
            notification,
        };

        for (const [key, definition] of Object.entries(questions)) {
            const value = validateOption(
                definition,
                getOption(snapshot, key, definition),
            );
            if (value === null) {
                setOption(
                    snapshot,
                    key,
                    definition,
                    getOption(defaultConfig, key, definition),
                );
                notifyInvalid(key);
            }
        }

        Object.freeze(snapshot.notification);
        return Object.freeze(snapshot);
    };

    const getPath = () => path;
    const exists = () => Argo.exists({ path });
    const defaults = () => getDefaults();

    const loadWithDefaults = async (defaultConfig) => {
        if (!exists()) {
            const snapshot = prepareSnapshot({}, defaultConfig);
            tp.config.TemplaterSuit = snapshot;
            return snapshot;
        }

        let configured;
        try {
            configured = (await Argo.read({ path })).clone();
        } catch (error) {
            if (error instanceof SyntaxError) {
                return defaultConfig;
            }
            throw error;
        }

        if (!isObject(configured)) {
            notify({
                message: `La configuración de Templater-Suit en "${path}" debe ser un objeto JSON.`,
                level: "error",
                target: "notice",
                duration: 5000,
            });
            return defaultConfig;
        }

        const snapshot = prepareSnapshot(configured, defaultConfig);
        tp.config.TemplaterSuit = snapshot;
        return snapshot;
    };

    const load = async () => {
        if (tp.config.TemplaterSuit) {
            return tp.config.TemplaterSuit;
        }
        return loadWithDefaults(getDefaults());
    };

    const persist = async (snapshot) => {
        if (exists()) {
            await new Argo({ path, data: snapshot }).write(true);
        } else {
            await Argo.create({ path, data: snapshot });
        }
        tp.config.TemplaterSuit = snapshot;
        return snapshot;
    };

    /**
     * Persist all patch values as JSON-serializable data. Unknown properties are
     * preserved but are not recursively validated or normalized.
     */
    const update = async (patch = {}) => {
        if (!isObject(patch)) {
            throw new TypeError("tS-config: el patch debe ser un objeto JSON.");
        }

        const defaultConfig = getDefaults();
        const base =
            tp.config.TemplaterSuit ?? (await loadWithDefaults(defaultConfig));
        const patchNotification = Object.hasOwn(patch, "notification")
            ? patch.notification
            : base.notification;
        const configured = {
            ...base,
            ...patch,
            notification: isObject(patchNotification)
                ? { ...base.notification, ...patchNotification }
                : patchNotification,
        };
        const snapshot = prepareSnapshot(configured, defaultConfig);
        return persist(snapshot);
    };

    const clean = async () => {
        if (!exists()) {
            return;
        }

        const configFile = await Argo.read({ path });
        const configured = configFile.clone();
        if (!isObject(configured)) {
            const message =
                "tS-config: la configuración debe ser un objeto JSON.";
            fail({ message, level: "error", cause: new TypeError(message) });
        }

        const defaultConfig = getDefaults();
        const retainKnownKeys = (value, defaults) =>
            Object.fromEntries(
                Object.entries(value).filter(([key]) =>
                    Object.hasOwn(defaults, key),
                ),
            );
        const cleaned = retainKnownKeys(configured, defaultConfig);
        let removedKeys =
            Object.keys(configured).length - Object.keys(cleaned).length;

        if (isObject(configured.notification)) {
            cleaned.notification = retainKnownKeys(
                configured.notification,
                defaultConfig.notification,
            );
            removedKeys +=
                Object.keys(configured.notification).length -
                Object.keys(cleaned.notification).length;
        }

        if (!removedKeys) {
            return;
        }

        configFile.replace(cleaned);
        await configFile.write(true);
        // El JSON conserva los valores conocidos; el snapshot sigue la validación habitual.
        tp.config.TemplaterSuit = prepareSnapshot(cleaned, defaultConfig);
        notify({
            message: `Configuración de Templater-Suit limpiada: ${removedKeys} claves desconocidas eliminadas.`,
        });
    };

    const wizard = async ({ force = false } = {}) => {
        if (exists() && force !== true) {
            notify({
                message:
                    "No se inició el wizard: ya existe una configuración de Templater-Suit.",
                level: "warn",
                target: "notice",
            });
            return false;
        }

        const defaultConfig = getDefaults();
        const base = tp.config.TemplaterSuit ?? defaultConfig;
        const candidate = {
            ...base,
            notification: isObject(base.notification)
                ? { ...base.notification }
                : { ...defaultConfig.notification },
        };
        for (const [key, question] of Object.entries(questions)) {
            while (true) {
                const current = getOption(candidate, key, question);
                const answer = question.suggester
                    ? await suggester({
                          ...question.suggester,
                          abortOnCancel: false,
                          placeholder: question.label,
                          initial: current,
                      })
                    : await prompt({
                          label: question.label,
                          initial: String(current),
                          abortOnCancel: false,
                      });

                if (answer === null || answer === undefined) {
                    break;
                }

                const value =
                    question.type === "number"
                        ? typeof answer === "string" && answer.trim() !== ""
                            ? Number(answer)
                            : Number.NaN
                        : answer;
                const validValue = validateOption(question, value);
                if (validValue === null) {
                    notify({
                        message: `El valor de "${key}" no es válido. Inténtalo de nuevo.`,
                        level: "warn",
                        target: "notice",
                    });
                    continue;
                }

                setOption(candidate, key, question, validValue);
                break;
            }
        }

        const confirmed = await confirm({
            placeholder: "¿Guardar la configuración de Templater-Suit?",
        });
        if (confirmed !== true) {
            return false;
        }

        const snapshot = prepareSnapshot(candidate, defaultConfig);
        return persist(snapshot);
    };

    return { getPath, exists, defaults, load, update, clean, wizard };
};
