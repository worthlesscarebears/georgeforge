(function () {
    "use strict";

    const TOAST_CONTAINER_ID = "gf-toast-container";
    const TOAST_DURATION_MS = 3500;
    const VARIANT_CLASSES = {
        success: "text-bg-success",
        danger: "text-bg-danger",
        error: "text-bg-danger",
        info: "text-bg-info",
        warning: "text-bg-warning",
    };

    function getConfig() {
        return window.GEORGEFORGE_CONFIG || {};
    }

    function t(key, params) {
        const config = getConfig();
        const translations = config.translations;
        let text =
            translations &&
            Object.prototype.hasOwnProperty.call(translations, key)
                ? translations[key]
                : key;

        if (params && typeof params === "object") {
            Object.keys(params).forEach((paramKey) => {
                const placeholder = `%(${paramKey})s`;
                text = text.split(placeholder).join(String(params[paramKey]));
            });
        }

        return text;
    }

    function getCsrfToken() {
        if (document.cookie && document.cookie !== "") {
            const cookies = document.cookie.split(";");
            for (let i = 0; i < cookies.length; i++) {
                const cookie = cookies[i].trim();
                if (cookie.startsWith("csrftoken=")) {
                    return decodeURIComponent(
                        cookie.substring("csrftoken=".length),
                    );
                }
            }
        }

        const config = getConfig();
        return config.csrfToken || "";
    }

    function getToastContainer() {
        let container = document.getElementById(TOAST_CONTAINER_ID);
        if (!container) {
            container = document.createElement("div");
            container.id = TOAST_CONTAINER_ID;
            container.className =
                "toast-container position-fixed bottom-0 end-0 p-3";
            container.style.zIndex = "1100";
            document.body.appendChild(container);
        }
        return container;
    }

    function showToast(message, variant = "success") {
        const container = getToastContainer();
        const bgClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.success;
        const useWhiteClose =
            bgClass === "text-bg-success" ||
            bgClass === "text-bg-danger" ||
            bgClass === "text-bg-info";

        const toastElement = document.createElement("div");
        toastElement.className = `toast align-items-center border-0 show ${bgClass}`;
        toastElement.setAttribute("role", "alert");
        toastElement.setAttribute("aria-live", "assertive");
        toastElement.setAttribute("aria-atomic", "true");

        const flexRow = document.createElement("div");
        flexRow.className = "d-flex";

        const toastBody = document.createElement("div");
        toastBody.className = "toast-body";
        toastBody.textContent = message;

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = useWhiteClose
            ? "btn-close btn-close-white me-2 m-auto"
            : "btn-close me-2 m-auto";
        closeBtn.setAttribute("aria-label", "Close");

        let removeTimer = null;
        const removeToast = () => {
            if (removeTimer !== null) {
                clearTimeout(removeTimer);
                removeTimer = null;
            }
            toastElement.remove();
        };

        closeBtn.addEventListener("click", removeToast);

        flexRow.appendChild(toastBody);
        flexRow.appendChild(closeBtn);
        toastElement.appendChild(flexRow);
        container.appendChild(toastElement);

        removeTimer = setTimeout(removeToast, TOAST_DURATION_MS);
    }

    function formatNumber(value) {
        const num = typeof value === "number" ? value : parseFloat(value);
        if (Number.isNaN(num)) {
            return "0.00";
        }

        const config = getConfig();
        const lang = config.languageCode || undefined;
        const options = {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        };

        try {
            return new Intl.NumberFormat(lang, options).format(num);
        } catch (_err) {
            return new Intl.NumberFormat(undefined, options).format(num);
        }
    }

    function formatISK(value) {
        return `${formatNumber(value)} ISK`;
    }

    function escapeHtml(str) {
        if (str === null || str === undefined) {
            return "";
        }
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function renderEveTypeHtml(iconUrl, pipUrl, name, size = 24) {
        const px = parseInt(size, 10) || 24;
        const pipHtml = pipUrl
            ? `<img class="pip" src="${escapeHtml(pipUrl)}" alt="" />`
            : "";

        return (
            `<div class="d-flex align-items-center gap-2">` +
            `<div class="position-relative flex-shrink-0" style="width: ${px}px; height: ${px}px;">` +
            `${pipHtml}` +
            `<img height="${px}" width="${px}" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(t("itemIconAlt"))}" />` +
            `</div>` +
            `<span>${escapeHtml(name)}</span>` +
            `</div>`
        );
    }

    function getDataTablesDefaults(overrides = {}) {
        const config = getConfig();
        const dtLanguageUrl =
            typeof config.dtLanguageUrl === "string"
                ? config.dtLanguageUrl.trim()
                : "";

        const defaults = {
            responsive: true,
            pageLength: 25,
            lengthMenu: [10, 25, 50, 100],
            stateSave: true,
            stateDuration: 0,
            stateSaveCallback: function (settings, data) {
                try {
                    localStorage.setItem(
                        `gf_dt2_${settings.sInstance}_${window.location.pathname}`,
                        JSON.stringify(data),
                    );
                } catch (_err) {
                    // Ignore storage quota / privacy mode errors
                }
            },
            stateLoadCallback: function (settings) {
                try {
                    const raw = localStorage.getItem(
                        `gf_dt2_${settings.sInstance}_${window.location.pathname}`,
                    );
                    return raw ? JSON.parse(raw) : null;
                } catch (_err) {
                    return null;
                }
            },
        };

        const merged = Object.assign({}, defaults, overrides);

        if (dtLanguageUrl) {
            merged.language = Object.assign(
                { url: dtLanguageUrl },
                overrides && overrides.language ? overrides.language : {},
            );
        } else if (overrides && overrides.language) {
            merged.language = Object.assign({}, overrides.language);
        }

        return merged;
    }

    window.georgeforge = Object.assign(window.georgeforge || {}, {
        getConfig,
        t,
        getCsrfToken,
        showToast,
        formatNumber,
        formatISK,
        escapeHtml,
        renderEveTypeHtml,
        getDataTablesDefaults,
    });
})();
