const DEFAULTS = {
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

module.exports = function (tp) {
    const configured = tp.config.TemplaterSuit;
    const resolved = {
        ...DEFAULTS,
        ...(configured ?? {}),
        notification: {
            ...DEFAULTS.notification,
            ...(configured?.notification ?? {}),
        },
    };

    Object.freeze(resolved.notification);
    return Object.freeze(resolved);
};
