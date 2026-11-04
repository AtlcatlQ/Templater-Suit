module.exports = async function (tp) {
    await tp.user["tS-config"](tp).load();
    return tp.user["tS-obAPI"](tp);
};
