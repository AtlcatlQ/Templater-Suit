/**
 * @description Ejecuta y resume los casos manuales de regresión.
 * @param {Object} tp - Instancia de Templater.
 */
module.exports = async function (tp) {
    const tests = tp.user["tS-tests"](tp);
    const totals = { pass: 0, fail: 0, manual: 0 };

    for (const [name, run] of Object.entries(tests)) {
        try {
            const result = await run();
            if (result === "pass") {
                totals.pass++;
                console.log(`[PASS] ${name}`);
            } else if (result === "manual") {
                totals.manual++;
                console.log(`[MANUAL] ${name}`);
            } else {
                totals.fail++;
                console.error(`[FAIL] ${name}: resultado inesperado`, result);
            }
        } catch (error) {
            totals.fail++;
            console.error(`[FAIL] ${name}`, error);
        }
    }

    const summary = `Templater-Suit: ${totals.pass} PASS, ${totals.fail} FAIL, ${totals.manual} MANUAL.`;
    console.log(summary);
    new Notice(summary, 0);
    return "";
};
