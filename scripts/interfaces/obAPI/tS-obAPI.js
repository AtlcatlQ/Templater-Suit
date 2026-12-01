/**
 * @description API de Obsidian Simplificada.
 */

module.exports = function (tp) {
    const config = tp.user["tS-resolveConfig"](tp);
    const { vault, fileManager } = app;

    const notify = ({
        message,
        level = "info",
        target = config.notification.target,
        duration = config.notification.duration,
    } = {}) => {
        const levels = ["trace", "debug", "info", "warn", "error", "silent"];

        if (typeof message !== "string") {
            throw new TypeError("notification.message debe ser un string.");
        }
        const levelIndex = levels.indexOf(level);
        if (levelIndex === -1) {
            throw new TypeError("notification.level no es válido.");
        }

        const threshold = config.notification.level;
        const thresholdIndex = levels.indexOf(threshold);
        if (thresholdIndex === -1) {
            throw new TypeError("notification.level configurado no es válido.");
        }
        if (level === "silent" || threshold === "silent") {
            return;
        }
        if (levelIndex < thresholdIndex) {
            return;
        }

        if (target === "notice") {
            if (
                !Number.isFinite(duration) ||
                !Number.isInteger(duration) ||
                duration < 0
            ) {
                throw new TypeError(
                    "notification.duration debe ser un entero finito no negativo.",
                );
            }
            new Notice(message, duration);
        } else if (target !== "console") {
            throw new TypeError("notification.target no es válido.");
        }

        const consoleMethodByLevel = {
            trace: "trace",
            debug: "debug",
            info: "log",
            warn: "warn",
            error: "error",
        };
        console[consoleMethodByLevel[level]](message);
    };

    const fail = ({
        message = "La operación falló.",
        level = "error",
        target,
        duration,
        cause,
    } = {}) => {
        notify({ message, level, target, duration });
        throw cause ?? new Error(message);
    };

    const attempt = async ({
        fn,
        message,
        messageOnFail,
        fallback,
        fallbackMessage,
        error,
    } = {}) => {
        const defaultMessage =
            messageOnFail ?? message ?? "La operación falló.";
        try {
            return await fn();
        } catch (originalError) {
            if (typeof fallback === "function") {
                try {
                    return await fallback();
                } catch (fallbackError) {
                    const finalMessage =
                        fallbackMessage ??
                        messageOnFail ??
                        message ??
                        "La operación falló.";
                    return fail({
                        message: finalMessage,
                        cause: error !== undefined ? error : fallbackError,
                    });
                }
            }
            return fail({
                message: defaultMessage,
                cause: error !== undefined ? error : originalError,
            });
        }
    };

    /** Equivalente local de obsidian.normalizePath (rutas relativas a la vault). */
    const normalizePath = (path = "") => {
        if (path == null) {
            return "";
        }
        return String(path)
            .normalize("NFC")
            .replace(/\u00A0/g, " ")
            .replace(/[\\/]+/g, "/")
            .replace(/^\/+|\/+$/g, "");
    };

    const resolvePath = ({ path = "", basePath = "" } = {}) => {
        const normalizeSeparators = (value = "") =>
            String(value ?? "")
                .normalize("NFC")
                .replace(/\\/g, "/");
        const requestedPath = normalizeSeparators(path);
        const requestedBasePath = normalizeSeparators(basePath);
        const isRootPath = requestedPath.startsWith("/");
        const segments = (
            isRootPath ? requestedPath : `${requestedBasePath}/${requestedPath}`
        ).split("/");
        const resolvedSegments = [];

        for (const segment of segments) {
            if (!segment || segment === ".") {
                continue;
            }
            if (segment === "..") {
                if (!resolvedSegments.length) {
                    throw new Error(
                        "La ruta intenta salir de la raíz de la vault.",
                    );
                }
                resolvedSegments.pop();
                continue;
            }
            resolvedSegments.push(segment);
        }

        return resolvedSegments.join("/");
    };

    const pathInfo = (path = "") => {
        const regex =
            /^(?:(?<folder>.*)[\\/])?(?<name>[^\\/]+?)(?:\.(?<extension>[^.\\/]+))?$/;
        const match = regex.exec(path);
        if (!match) {
            fail({ message: `La ruta de archivo "${path}" no es válida.` });
        }
        const groups = match.groups || {};
        if (!groups.folder) {
            groups.folder = "";
        }
        return groups;
    };

    const parsePath = ({ folder = "", name, extension = "" } = {}) => {
        if (typeof name !== "string") {
            fail({ message: `El nombre del archivo no es válido.` });
        }
        const normalizedName = name.trim();
        if (!normalizedName) {
            fail({ message: `El nombre del archivo no es válido.` });
        }
        const normalizedFolder = normalizePath(folder);
        let path = normalizedFolder
            ? `${normalizedFolder}/${normalizedName}`
            : normalizedName;
        if (extension) {
            path += `.${extension}`.trim();
        }
        return normalizePath(path);
    };

    const requirePath = (path = "") => parsePath(pathInfo(path));

    const resolve = ({ path = "", basePath = "" } = {}) =>
        resolvePath({ path: requirePath(path.trim()), basePath });

    const findFile = ({ path = "", basePath = "" } = {}) =>
        vault.getFileByPath(resolve({ path, basePath }));

    const requireFile = ({ path = "", basePath = "" } = {}) => {
        const fileObject = findFile({ path, basePath });
        if (!fileObject) {
            fail({ message: `El archivo "${path}" no existe.` });
        }
        return fileObject;
    };

    const normalizeFolder = (folder = "") => {
        const normalized = normalizePath(folder);
        return !normalized || normalized === "." ? "" : normalized;
    };

    const validateCollisionOptions = ({
        overwrite = false,
        increment = false,
    } = {}) => {
        if (overwrite && increment) {
            fail({
                message: `Las opciones "overwrite" e "increment" son mutuamente excluyentes.`,
            });
        }
    };

    const incrementedPath = (path = "") => {
        const { folder, name, extension } = pathInfo(path);
        const normalizedExtension = extension || "md";
        const suffix = name.match(/ \((\d+)\)$/);
        const baseName = name.replace(/ \(\d+\)$/, "");
        const firstIndex = suffix ? Number(suffix[1]) + 1 : 1;
        for (let index = firstIndex; ; index++) {
            const candidate = parsePath({
                folder,
                name: `${baseName} (${index})`,
                extension: normalizedExtension,
            });
            if (!ObAPI.file({ path: candidate })) {
                return candidate;
            }
        }
    };

    const resolveUserPath = ({
        path = "",
        basePath = "",
        defaultExt = "md",
        extensionFallbackFrom = null,
    } = {}) => {
        const resolved = resolvePath({ path, basePath });
        let { folder, name, extension } = pathInfo(resolved);
        if (
            !extension &&
            extensionFallbackFrom &&
            extensionFallbackFrom.extension
        ) {
            extension = extensionFallbackFrom.extension;
        }
        if (!extension) {
            extension = defaultExt;
        }
        const parsed = parsePath({ folder, name, extension });
        return { folder, name, extension, parsed };
    };

    // API de Obsidian Simplificada.
    const ObAPI = {
        // STORAGE
        // (Necesitan ser wrappers para que no perder el `this` de app)
        load: (key) => app.loadLocalStorage(key),
        save: (key, data) => app.saveLocalStorage(key, data),

        // GETTERS (Archivos y Carpetas)
        file: findFile,
        folder: ({ path = "", basePath = "" } = {}) => {
            const folder = normalizeFolder(resolvePath({ path, basePath }));
            return folder === ""
                ? vault.getRoot()
                : vault.getFolderByPath(folder);
        },
        root: () => vault.getRoot(),
        content: async ({ path = "", basePath = "" } = {}) =>
            await vault.read(requireFile({ path, basePath })),

        // path helpers
        normalizePath: normalizePath,
        resolvePath: resolvePath,
        pathInfo: pathInfo,
        parsePath: parsePath,
        requirePath: requirePath,
        fail: fail,
        attempt: attempt,
        notify: notify,

        // CONSTRUCTORS
        create: async ({
            path = "",
            data = "",
            options = {},
            overwrite = false,
            increment = false,
            basePath = "",
        } = {}) => {
            validateCollisionOptions({ overwrite, increment });
            const { folder, parsed: newPath } = resolveUserPath({
                path,
                basePath,
                defaultExt: "md",
            });
            if (increment) {
                const incremented = incrementedPath(newPath);
                await ObAPI.createFolder({ path: folder });
                return await vault.create(incremented, data, options);
            }
            const existingFile = ObAPI.file({ path: newPath });
            if (existingFile) {
                if (!overwrite) {
                    fail({ message: `El archivo "${newPath}" ya existe.` });
                }
                await vault.modify(existingFile, data, options);
                return existingFile;
            }
            await ObAPI.createFolder({ path: folder });
            return await vault.create(newPath, data, options);
        },

        createFolder: async ({ path = "", basePath = "" } = {}) => {
            path = resolvePath({ path, basePath });
            if (!path) {
                return ObAPI.folder({ path: "" });
            }
            const existed = Boolean(ObAPI.folder({ path }));
            const folders = path.split("/").filter(Boolean);
            for (let i = 1; i <= folders.length; i++) {
                const folder = folders.slice(0, i).join("/");
                if (!ObAPI.folder({ path: folder })) {
                    await vault.createFolder(folder);
                }
            }
            if (!existed) {
                notify({
                    message: `Carpeta creada: "${path}".`,
                    level: "info",
                });
            }
            return ObAPI.folder({ path });
        },

        // OPERATIONS
        copy: async ({
            source = "",
            destination = "",
            overwrite = false,
            increment = false,
            basePath = "",
        } = {}) => {
            validateCollisionOptions({ overwrite, increment });
            const sourcePath = resolve({ path: source, basePath });
            const fileObject = requireFile({ path: sourcePath });
            let targetPath;
            let shouldIncrement = increment;
            if (!destination.trim()) {
                // El destino derivado ya está resuelto desde la raíz de la vault: no se recombina con basePath.
                targetPath = fileObject.path;
                shouldIncrement = true;
            } else {
                const { parsed } = resolveUserPath({
                    path: destination,
                    basePath,
                    defaultExt: "md",
                });
                targetPath = parsed;
            }
            const { folder } = pathInfo(targetPath);
            let newPath = targetPath;
            if (shouldIncrement) {
                newPath = incrementedPath(newPath);
            }
            if (!shouldIncrement && newPath === sourcePath) {
                notify({
                    message: `La copia no se realizó: el destino es el mismo que el origen.`,
                    level: "info",
                });
                return fileObject;
            }
            if (ObAPI.folder({ path: newPath })) {
                fail({ message: `El destino "${newPath}" es una carpeta.` });
            }
            const existingFile = ObAPI.file({ path: newPath });
            if (existingFile && overwrite) {
                await vault.modify(existingFile, await vault.read(fileObject));
                return existingFile;
            }
            if (existingFile) {
                fail({ message: `El archivo "${newPath}" ya existe.` });
            }
            await ObAPI.createFolder({ path: folder });
            await vault.copy(fileObject, newPath);
            return requireFile({ path: newPath });
        },

        // Rename
        relocate: async ({
            source = "",
            newPath = "",
            overwrite = false,
            increment = false,
            basePath = "",
        } = {}) => {
            validateCollisionOptions({ overwrite, increment });
            const sourcePath = resolve({ path: source, basePath });
            const fileObject = requireFile({ path: sourcePath });
            const { parsed: targetPathResolved } = resolveUserPath({
                path: newPath,
                basePath,
                defaultExt: "md",
                extensionFallbackFrom: fileObject,
            });
            let targetPath = targetPathResolved;
            if (increment) {
                targetPath = incrementedPath(targetPath);
            }
            const { folder } = pathInfo(targetPath);
            if (ObAPI.folder({ path: targetPath })) {
                fail({ message: `El destino "${targetPath}" es una carpeta.` });
            }
            const existingFile = ObAPI.file({ path: targetPath });
            if (existingFile && existingFile.path !== fileObject.path) {
                if (!overwrite) {
                    fail({ message: `El archivo "${targetPath}" ya existe.` });
                }
                await vault.delete(existingFile);
            }
            if (targetPath === fileObject.path) {
                return fileObject;
            }
            await ObAPI.createFolder({ path: folder });
            await fileManager.renameFile(fileObject, targetPath);
            return requireFile({ path: targetPath });
        },
        move: async ({
            source = "",
            folder = "",
            overwrite = false,
            increment = false,
            basePath = "",
        } = {}) => {
            // Sirve únicamente para cambiar la carpeta del archivo. No el nombre del archivo.
            validateCollisionOptions({ overwrite, increment });
            const fileObject = requireFile({ path: source, basePath });
            let { basename: name, extension } = fileObject;
            folder = normalizeFolder(folder);
            const newPath = parsePath({ folder, name, extension });
            return await ObAPI.relocate({
                source,
                newPath,
                overwrite,
                increment,
                basePath,
            });
        },
        rename: async ({
            source = "",
            title = "",
            overwrite = false,
            increment = false,
            basePath = "",
        } = {}) => {
            // Preferible cuando solo se desea cambiar el nombre del archivo.
            // Sin embargo, soporta también cambiar la carpeta del archivo.
            validateCollisionOptions({ overwrite, increment });
            const sourcePath = resolve({ path: source, basePath });
            const fileObject = requireFile({ path: sourcePath });
            let { basename: name, parent, extension } = fileObject;
            let folder = normalizeFolder(parent?.path ?? "");
            if (title !== "") {
                const titleInfo = resolveUserPath({
                    path: title,
                    basePath,
                    defaultExt: "md",
                    extensionFallbackFrom: fileObject,
                });
                folder = titleInfo.folder || folder;
                name = titleInfo.name;
                extension = titleInfo.extension;
            }
            const newPath = parsePath({ folder, name, extension });
            return await ObAPI.relocate({
                source: sourcePath,
                newPath,
                overwrite,
                increment,
            });
        },

        // Delete
        trash: async ({ path = "", basePath = "" } = {}) =>
            await fileManager.trashFile(requireFile({ path, basePath })),
        delete: async ({ path = "", basePath = "" } = {}) =>
            await vault.delete(requireFile({ path, basePath })),

        // Modify
        rewrite: async ({
            path = "",
            data = "",
            options = {},
            basePath = "",
        } = {}) =>
            await vault.modify(requireFile({ path, basePath }), data, options),
        metadata: async ({
            path = "",
            fn = (frontmatter) => {},
            basePath = "",
        } = {}) =>
            await fileManager.processFrontMatter(
                requireFile({ path, basePath }),
                fn,
            ),
        append: async ({
            path = "",
            data = "",
            options = {},
            basePath = "",
        } = {}) =>
            await vault.append(requireFile({ path, basePath }), data, options),
        process: async ({
            path = "",
            fn = (data) => {},
            options = {},
            basePath = "",
        } = {}) =>
            await vault.process(requireFile({ path, basePath }), fn, options),
    };

    return ObAPI;
};
