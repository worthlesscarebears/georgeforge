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

    const numberFormatterCache = new Map();
    const dateFormatterCache = new Map();

    function getConfig() {
        return window.GEORGEFORGE_CONFIG || {};
    }

    function gettextMsg(msgid, params) {
        const translator =
            typeof window.gettext === "function"
                ? window.gettext
                : (msg) => msg;
        const translated = translator(msgid);
        if (params && typeof params === "object") {
            if (typeof window.interpolate === "function") {
                return window.interpolate(translated, params, true);
            }
            let text = translated;
            Object.keys(params).forEach((paramKey) => {
                text = text
                    .split(`%(${paramKey})s`)
                    .join(String(params[paramKey]));
            });
            return text;
        }
        return translated;
    }

    // Legacy key lookup bridged onto Django's JavaScriptCatalog gettext()
    const LEGACY_MSGIDS = {
        cartItemNotFound: () => gettextMsg("Item not found"),
        cartAddedItem: (p) =>
            gettextMsg("Added %(quantity)sx %(name)s to cart", p),
        cartRemovedItem: (p) => gettextMsg("Removed %(name)s from cart", p),
        cartMinQuantity: () => gettextMsg("Quantity must be at least 1"),
        cartEmpty: () => gettextMsg("Your cart is empty"),
        cartSelectDelivery: () =>
            gettextMsg("Please select a delivery location"),
        cartPerUnit: () => gettextMsg("/ unit"),
        cartDeposit: () => gettextMsg("deposit"),
        itemIconAlt: () => gettextMsg("Item Icon"),
        orderDeposit: () => gettextMsg("Deposit"),
        orderDepositDue: () => gettextMsg("Deposit due"),
        orderDiscount: () => gettextMsg("Discount"),
        orderAllStatuses: () => gettextMsg("All statuses"),
        orderFilterStatus: () => gettextMsg("Status"),
        orderSystemUpdated: () =>
            gettextMsg("Delivery system updated successfully"),
        orderSystemRequired: () => gettextMsg("Delivery system is required"),
        orderStatusUpdated: () => gettextMsg("Status updated successfully"),
        orderStatusRequired: () => gettextMsg("Status is required"),
        orderPaidUpdated: () => gettextMsg("Payment updated successfully"),
        orderPaidInvalid: () => gettextMsg("Valid payment amount is required"),
        orderPaidNegative: () => gettextMsg("Negative payment not allowed"),
        orderEstimatedDateUpdated: () =>
            gettextMsg("Estimated delivery date updated successfully"),
        orderUpdateFailed: () => gettextMsg("Failed to update order"),
        orderSave: () => gettextMsg("Save"),
        orderCancel: () => gettextMsg("Cancel"),
        orderEdit: () => gettextMsg("Edit"),
        orderEstimatedDatePlaceholder: () => gettextMsg("e.g. 2026-05-01"),
        orderQuantityUpdated: () => gettextMsg("Quantity updated successfully"),
        orderPriceUpdated: () => gettextMsg("Price updated successfully"),
        orderDateUpdated: () => gettextMsg("Order date updated successfully"),
        orderDeliveredAtUpdated: () =>
            gettextMsg("Delivery date updated successfully"),
        orderDepositTakenUpdated: () =>
            gettextMsg("Deposit status updated successfully"),
        orderNotesUpdated: () => gettextMsg("Notes updated successfully"),
        orderBulkUpdated: (p) => gettextMsg("Updated %(count)s order(s)", p),
        orderCreated: () => gettextMsg("Order created successfully"),
        orderNumberInvalid: () =>
            gettextMsg("Valid non-negative number is required"),
        orderQuantityInvalid: () => gettextMsg("Quantity must be at least 1"),
        orderDays: () => gettextMsg("Days"),
        orderReq: () => gettextMsg("Req"),
        orderInStore: () => gettextMsg("In store"),
        orderNoMatches: () => gettextMsg("No matches found"),
        orderPilotRequired: () => gettextMsg("Please select a pilot"),
        orderItemRequired: () => gettextMsg("Please select an item"),
    };

    function t(key, params) {
        if (Object.prototype.hasOwnProperty.call(LEGACY_MSGIDS, key)) {
            return LEGACY_MSGIDS[key](params);
        }
        return gettextMsg(key, params);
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

    async function requestJson(url, payload, method = "POST") {
        const response = await fetch(url, {
            method,
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": getCsrfToken(),
                "X-Requested-With": "XMLHttpRequest",
            },
            body: JSON.stringify(payload),
        });

        let data = null;
        try {
            data = await response.json();
        } catch (_err) {
            data = null;
        }

        if (!response.ok || !data || !data.success) {
            throw new Error(
                (data && data.error) || gettextMsg("Failed to update order"),
            );
        }
        return data;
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
        toastElement.className = `toast align-items-center border-0 ${bgClass}`;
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
        closeBtn.setAttribute("data-bs-dismiss", "toast");
        closeBtn.setAttribute("aria-label", gettextMsg("Close"));

        flexRow.appendChild(toastBody);
        flexRow.appendChild(closeBtn);
        toastElement.appendChild(flexRow);
        container.appendChild(toastElement);

        if (window.bootstrap && typeof window.bootstrap.Toast === "function") {
            const toast = window.bootstrap.Toast.getOrCreateInstance(
                toastElement,
                {
                    autohide: true,
                    delay: TOAST_DURATION_MS,
                },
            );
            toastElement.addEventListener(
                "hidden.bs.toast",
                () => {
                    toast.dispose();
                    toastElement.remove();
                },
                { once: true },
            );
            toast.show();
        } else {
            toastElement.classList.add("show");
            const removeToast = () => toastElement.remove();
            closeBtn.addEventListener("click", removeToast, { once: true });
            setTimeout(removeToast, TOAST_DURATION_MS);
        }
    }

    function getNumberFormatter(lang) {
        const key = lang || "__default__";
        if (numberFormatterCache.has(key)) {
            return numberFormatterCache.get(key);
        }
        const options = {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        };
        let formatter;
        try {
            formatter = new Intl.NumberFormat(lang || undefined, options);
        } catch (_err) {
            formatter = new Intl.NumberFormat(undefined, options);
        }
        numberFormatterCache.set(key, formatter);
        return formatter;
    }

    function formatNumber(value) {
        const num = typeof value === "number" ? value : parseFloat(value);
        if (Number.isNaN(num)) {
            return "0.00";
        }
        const config = getConfig();
        return getNumberFormatter(config.languageCode).format(num);
    }

    function formatISK(value) {
        return `${formatNumber(value)} ISK`;
    }

    function getDateFormatter(lang) {
        const key = lang || "__default__";
        if (dateFormatterCache.has(key)) {
            return dateFormatterCache.get(key);
        }
        const options = {
            year: "numeric",
            month: "short",
            day: "numeric",
            timeZone: "UTC",
        };
        let formatter;
        try {
            formatter = new Intl.DateTimeFormat(lang || undefined, options);
        } catch (_err) {
            formatter = new Intl.DateTimeFormat(undefined, options);
        }
        dateFormatterCache.set(key, formatter);
        return formatter;
    }

    function formatIsoDate(isoDate) {
        if (!isoDate) {
            return "";
        }
        const parts = String(isoDate).split("-");
        if (parts.length !== 3) {
            return String(isoDate);
        }
        const year = Number(parts[0]);
        const month = Number(parts[1]);
        const day = Number(parts[2]);
        if (!year || !month || !day) {
            return String(isoDate);
        }
        const config = getConfig();
        const dt = new Date(Date.UTC(year, month - 1, day));
        return getDateFormatter(config.languageCode).format(dt);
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
            `<img height="${px}" width="${px}" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(gettextMsg("Item Icon"))}" />` +
            `</div>` +
            `<span>${escapeHtml(name)}</span>` +
            `</div>`
        );
    }

    function getProcessingIndicatorHtml() {
        const tpl = document.getElementById("gf-dt-processing-tpl");
        return tpl ? tpl.innerHTML.trim() : "";
    }

    function compactDataTablesParams(d, extra = {}) {
        const params = {
            draw: d && d.draw !== undefined ? d.draw : 1,
            start: d && d.start !== undefined ? d.start : 0,
            length: d && d.length !== undefined ? d.length : 25,
        };

        const searchValue =
            d && d.search && typeof d.search.value === "string"
                ? d.search.value
                : "";
        if (searchValue !== "") {
            params["search[value]"] = searchValue;
        }

        const columns = Array.isArray(d && d.columns) ? d.columns : [];
        const order = Array.isArray(d && d.order) ? d.order : [];
        order.forEach((entry, idx) => {
            if (!entry) return;
            const colIdx = Number(entry.column);
            if (!Number.isInteger(colIdx) || colIdx < 0) return;
            const dir = String(entry.dir || "asc");
            params[`order[${idx}][column]`] = colIdx;
            params[`order[${idx}][dir]`] = dir;
            const col = columns[colIdx];
            if (col && typeof col.data === "string" && col.data) {
                params[`columns[${colIdx}][data]`] = col.data;
            }
        });

        Object.entries(extra || {}).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== "") {
                params[key] = value;
            }
        });

        return params;
    }

    function getDataTablesDefaults(overrides = {}) {
        const config = getConfig();
        const dtLanguageUrl =
            typeof config.dtLanguageUrl === "string"
                ? config.dtLanguageUrl.trim()
                : "";
        const processingHtml = getProcessingIndicatorHtml();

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
        const language = Object.assign(
            {},
            dtLanguageUrl ? { url: dtLanguageUrl } : {},
            processingHtml ? { processing: processingHtml } : {},
            overrides && overrides.language ? overrides.language : {},
        );
        if (Object.keys(language).length > 0) {
            merged.language = language;
        }

        return merged;
    }

    window.georgeforge = Object.assign(window.georgeforge || {}, {
        getConfig,
        gettext: gettextMsg,
        t,
        getCsrfToken,
        requestJson,
        showToast,
        formatNumber,
        formatISK,
        formatIsoDate,
        escapeHtml,
        renderEveTypeHtml,
        compactDataTablesParams,
        getDataTablesDefaults,
    });
})();
