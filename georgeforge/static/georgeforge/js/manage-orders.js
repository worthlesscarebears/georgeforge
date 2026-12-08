(function () {
    "use strict";

    const BUCKET_STORAGE_KEY = "gf_manage_bucket_v1";
    const REJECTED_STATUS = 60;
    const DELIVERED_STATUS = 50;

    function getHelper() {
        return window.georgeforge;
    }

    function readMeta() {
        const metaEl = document.getElementById("georgeforge-orders-meta");
        if (!metaEl) {
            return {
                statuses: [],
                deliverySystems: [],
                itemGroups: [],
                managerCharacterName: "",
                urls: {},
            };
        }
        try {
            const parsed = JSON.parse(metaEl.textContent || "{}");
            return {
                statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
                deliverySystems: Array.isArray(parsed.deliverySystems)
                    ? parsed.deliverySystems
                    : [],
                itemGroups: Array.isArray(parsed.itemGroups)
                    ? parsed.itemGroups
                    : [],
                managerCharacterName: parsed.managerCharacterName || "",
                urls: parsed.urls || {},
            };
        } catch (_err) {
            return {
                statuses: [],
                deliverySystems: [],
                itemGroups: [],
                managerCharacterName: "",
                urls: {},
            };
        }
    }

    function debounce(fn, delayMs) {
        let timer = null;
        return function (...args) {
            if (timer !== null) {
                clearTimeout(timer);
            }
            timer = setTimeout(() => {
                timer = null;
                fn.apply(this, args);
            }, delayMs);
        };
    }

    function renderSelectHtml(
        cssClass,
        url,
        currentValue,
        options,
        ariaLabel,
        extraAttrs = "",
    ) {
        const gf = getHelper();
        const curr = String(currentValue ?? "");
        const hasCurr = options.some((opt) => String(opt.value) === curr);
        let optsHtml = "";
        if (!hasCurr && curr !== "") {
            optsHtml += `<option value="${gf.escapeHtml(curr)}" selected>${gf.escapeHtml(curr)}</option>`;
        }
        options.forEach((opt) => {
            const val = String(opt.value);
            const sel = val === curr ? " selected" : "";
            optsHtml += `<option value="${gf.escapeHtml(val)}"${sel}>${gf.escapeHtml(opt.label)}</option>`;
        });
        return (
            `<select class="form-select form-select-sm gf-inline-select ${cssClass}"` +
            ` data-url="${gf.escapeHtml(url)}"` +
            ` data-current="${gf.escapeHtml(curr)}"` +
            ` aria-label="${gf.escapeHtml(ariaLabel)}" ${extraAttrs}>` +
            `${optsHtml}` +
            `</select>`
        );
    }

    function renderInlineCell(
        field,
        url,
        current,
        displayHtml,
        extraClass = "",
    ) {
        const gf = getHelper();
        const editLabel = gf.escapeHtml(gf.gettext("Edit"));
        return (
            `<div class="gf-inline-cell ${extraClass}"` +
            ` data-field="${gf.escapeHtml(field)}"` +
            ` data-url="${gf.escapeHtml(url)}"` +
            ` data-current="${gf.escapeHtml(current)}"` +
            ` title="${editLabel}">` +
            `${displayHtml}` +
            `</div>`
        );
    }

    function renderDepositCell(row) {
        const gf = getHelper();
        const url = (row.urls && row.urls.update) || "";
        const paidNum = parseFloat(row.paid || "0");
        const reqNum = parseFloat(row.deposit || "0");
        const isRejected = Number(row.status) === REJECTED_STATUS;
        const isActive = Number(row.status) < DELIVERED_STATUS;

        const displayText =
            paidNum === 0
                ? `<span class="text-muted">0.00</span>`
                : `<span class="fw-semibold">${gf.escapeHtml(gf.formatNumber(paidNum))}</span>`;

        let reqHtml = "";
        if (
            isActive &&
            !isRejected &&
            !Number.isNaN(reqNum) &&
            !Number.isNaN(paidNum) &&
            reqNum > paidNum
        ) {
            reqHtml =
                `<div class="small text-warning">` +
                `(${gf.escapeHtml(gf.t("orderReq"))}: ${gf.escapeHtml(gf.formatNumber(reqNum))})` +
                `</div>`;
        }

        return renderInlineCell(
            "paid",
            url,
            row.paid || "0",
            `${displayText}${reqHtml}`,
            "gf-num",
        );
    }

    function renderTotalCell(row) {
        const gf = getHelper();
        const discountNum = parseFloat(row.discount_amount || "0");
        const discountLabel = row.discount_label || "";
        const effectiveTotal = parseFloat(row.effective_total || "0");

        let discountHtml = "";
        if (!Number.isNaN(discountNum) && discountNum > 0) {
            const labelPart = discountLabel
                ? ` (${gf.escapeHtml(discountLabel)})`
                : "";
            discountHtml =
                `<div class="small text-success">` +
                `-${gf.escapeHtml(gf.formatNumber(discountNum))}${labelPart}` +
                `</div>`;
        }

        return (
            `<div class="gf-num fw-semibold gf-financial-val">` +
            `${gf.escapeHtml(gf.formatNumber(effectiveTotal))}` +
            `${discountHtml}` +
            `</div>`
        );
    }

    function renderRemainingCell(row) {
        const gf = getHelper();
        const rem = parseFloat(row.remaining || "0");
        let colorClass = "";
        if (Number(row.status) === REJECTED_STATUS) {
            colorClass = "text-muted";
        } else if (rem <= 0) {
            colorClass = "text-success";
        }
        return `<span class="gf-num gf-financial-val ${colorClass}">${gf.escapeHtml(gf.formatNumber(rem))}</span>`;
    }

    function buildColumns(meta, selectedIds) {
        const gf = getHelper();

        return [
            {
                data: null,
                orderable: false,
                searchable: false,
                width: "34px",
                className: "text-center",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return "";
                    }
                    const checked = selectedIds.has(Number(row.id))
                        ? " checked"
                        : "";
                    return (
                        `<input type="checkbox" class="form-check-input gf-row-select"` +
                        ` value="${gf.escapeHtml(row.id)}"${checked}` +
                        ` aria-label="Select order ${gf.escapeHtml(row.id)}" />`
                    );
                },
            },
            {
                data: "id",
                width: "48px",
                className: "text-end gf-num",
                render: (_data, _type, row) => gf.escapeHtml(row.id),
            },
            {
                data: "created_at",
                type: "string",
                width: "105px",
                className: "text-start gf-num gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.created_at || "";
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const formatted = row.created_at
                        ? gf.escapeHtml(gf.formatIsoDate(row.created_at))
                        : `<span class="text-muted">—</span>`;
                    return renderInlineCell(
                        "created_at",
                        url,
                        row.created_at || "",
                        formatted,
                    );
                },
            },
            {
                data: "character_name",
                type: "string",
                className: "text-start fw-medium",
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.escapeHtml(row.character_name)
                        : row.character_name,
            },
            {
                data: "eve_type_name",
                type: "string",
                className: "text-start",
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.renderEveTypeHtml(
                              row.icon_url,
                              row.pip_url,
                              row.eve_type_name,
                              20,
                          )
                        : row.eve_type_name,
            },
            {
                data: "group_name",
                type: "string",
                className: "text-start",
                render: (_data, type, row) =>
                    type === "display"
                        ? `<span class="badge text-bg-secondary fw-normal">${gf.escapeHtml(row.group_name || "—")}</span>`
                        : row.group_name || "",
            },
            {
                data: "quantity",
                width: "64px",
                className: "text-end gf-num gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.quantity;
                    }
                    const url = (row.urls && row.urls.update) || "";
                    return renderInlineCell(
                        "quantity",
                        url,
                        row.quantity,
                        gf.escapeHtml(row.quantity),
                    );
                },
            },
            {
                data: "price",
                width: "125px",
                className: "text-end gf-num gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.price;
                    }
                    const url = (row.urls && row.urls.update) || "";
                    return renderInlineCell(
                        "price",
                        url,
                        row.price,
                        `<span class="gf-financial-val">${gf.escapeHtml(gf.formatNumber(row.price))}</span>`,
                    );
                },
            },
            {
                data: "subtotal",
                width: "125px",
                className: "text-end gf-num gf-financial-val",
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.escapeHtml(gf.formatNumber(row.subtotal))
                        : row.subtotal,
            },
            {
                data: "effective_total",
                width: "130px",
                className: "text-end",
                render: (_data, type, row) =>
                    type === "display"
                        ? renderTotalCell(row)
                        : row.effective_total,
            },
            {
                data: "paid",
                width: "130px",
                className: "text-end gf-editable-td",
                render: (_data, type, row) =>
                    type === "display" ? renderDepositCell(row) : row.paid,
            },
            {
                data: "deposit_taken_from_master",
                width: "110px",
                className: "text-center",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.deposit_taken_from_master
                            ? gf.gettext("Yes")
                            : gf.gettext("No");
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const checked = row.deposit_taken_from_master
                        ? " checked"
                        : "";
                    const label = gf.gettext(
                        "Deposit taken from Master Wallet for order %(id)s",
                        { id: row.id },
                    );
                    return (
                        `<input type="checkbox" class="form-check-input gf-edit-deposit-taken"` +
                        ` data-url="${gf.escapeHtml(url)}"${checked}` +
                        ` aria-label="${gf.escapeHtml(label)}" />`
                    );
                },
            },
            {
                data: "remaining",
                width: "130px",
                className: "text-end",
                render: (_data, type, row) =>
                    type === "display"
                        ? renderRemainingCell(row)
                        : row.remaining,
            },
            {
                data: "status",
                width: "155px",
                className: "text-start",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.status_display;
                    }
                    const url = (row.urls && row.urls.update) || "";
                    return renderSelectHtml(
                        "gf-edit-status",
                        url,
                        row.status,
                        meta.statuses,
                        gf.gettext("Status"),
                    );
                },
            },
            {
                data: "estimated_delivery_date",
                type: "string",
                width: "110px",
                className: "text-start gf-num gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.estimated_delivery_date || "";
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const val = row.estimated_delivery_date || "";
                    const display = val
                        ? gf.escapeHtml(val)
                        : `<span class="text-muted">—</span>`;
                    return renderInlineCell(
                        "estimated_delivery_date",
                        url,
                        val,
                        display,
                    );
                },
            },
            {
                data: "delivered_at",
                type: "string",
                width: "110px",
                className: "text-start gf-num gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.delivered_at || "";
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const val = row.delivered_at || "";
                    const display = val
                        ? gf.escapeHtml(gf.formatIsoDate(val))
                        : `<span class="text-muted">—</span>`;
                    return renderInlineCell("delivered_at", url, val, display);
                },
            },
            {
                data: "time_to_complete",
                orderable: false,
                width: "85px",
                className: "text-end gf-num",
                render: (_data, type, row) => {
                    const days = row.time_to_complete;
                    if (days === null || days === undefined) {
                        return type === "display"
                            ? `<span class="text-muted">—</span>`
                            : "";
                    }
                    return `${gf.escapeHtml(days)} ${gf.escapeHtml(gf.gettext("Days"))}`;
                },
            },
            {
                data: "delivery_system_name",
                type: "string",
                width: "150px",
                className: "text-start",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.delivery_system_name;
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const sysOpts = meta.deliverySystems.map((ds) => ({
                        value: ds.id,
                        label: ds.name,
                    }));
                    const hasCurr = sysOpts.some(
                        (opt) =>
                            String(opt.value) ===
                            String(row.delivery_system_id),
                    );
                    if (!hasCurr && row.delivery_system_id) {
                        sysOpts.unshift({
                            value: row.delivery_system_id,
                            label: row.delivery_system_name,
                        });
                    }
                    return renderSelectHtml(
                        "gf-edit-system",
                        url,
                        row.delivery_system_id,
                        sysOpts,
                        gf.gettext("Delivery System"),
                    );
                },
            },
            {
                data: "notes",
                type: "string",
                orderable: false,
                width: "220px",
                className: "text-start gf-editable-td",
                render: (_data, type, row) => {
                    if (type !== "display") {
                        return row.notes || "";
                    }
                    const url = (row.urls && row.urls.update) || "";
                    const text = row.notes || "";
                    const display = text
                        ? gf.escapeHtml(text)
                        : `<span class="text-muted">—</span>`;
                    return renderInlineCell(
                        "notes",
                        url,
                        text,
                        display,
                        "gf-notes-cell",
                    );
                },
            },
        ];
    }

    function updateSummaryBar(summary) {
        const gf = getHelper();
        if (!summary) {
            return;
        }
        const ordersEl = document.getElementById("gf-kpi-orders");
        const totalEl = document.getElementById("gf-kpi-total");
        const paidEl = document.getElementById("gf-kpi-paid");
        const remainingEl = document.getElementById("gf-kpi-remaining");

        if (ordersEl) {
            ordersEl.textContent = `${summary.order_count} / ${summary.total_units}`;
        }
        if (totalEl) {
            totalEl.textContent = gf.formatISK(summary.total_value);
        }
        if (paidEl) {
            paidEl.textContent = gf.formatISK(summary.total_paid);
        }
        if (remainingEl) {
            remainingEl.textContent = gf.formatISK(summary.total_remaining);
        }
    }

    function setupColumnVisibilityMenu(dt) {
        const menuEl = document.getElementById("gf-colvis-menu");
        if (!menuEl) {
            return;
        }

        const gf = getHelper();
        const headers = Array.from(dt.columns().header()).map((th) =>
            th.textContent.trim(),
        );

        // DataTables 2 stateSave persists column visibility automatically; read live state.
        let html = "";
        headers.forEach((label, idx) => {
            if (idx === 0 || idx === 1 || idx === 3 || idx === 4) {
                return;
            }
            const visible = dt.column(idx).visible();
            html +=
                `<div class="form-check form-check-sm mb-1">` +
                `<input class="form-check-input gf-colvis-toggle" type="checkbox"` +
                ` id="gf-colvis-${idx}" data-col-idx="${idx}"${visible ? " checked" : ""} />` +
                `<label class="form-check-label small" for="gf-colvis-${idx}">` +
                `${gf.escapeHtml(label)}` +
                `</label>` +
                `</div>`;
        });
        html +=
            `<hr class="my-1" />` +
            `<button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="gf-colvis-reset">${gf.escapeHtml(gf.gettext("Reset columns"))}</button>`;
        menuEl.innerHTML = html;
        dt.columns.adjust();

        menuEl.addEventListener("change", (event) => {
            const input = event.target;
            if (
                !(input instanceof HTMLInputElement) ||
                !input.classList.contains("gf-colvis-toggle")
            ) {
                return;
            }
            const colIdx = Number(input.dataset.colIdx);
            dt.column(colIdx).visible(input.checked);
            dt.columns.adjust();
        });

        const resetBtn = menuEl.querySelector("#gf-colvis-reset");
        if (resetBtn) {
            resetBtn.addEventListener("click", () => {
                menuEl
                    .querySelectorAll(".gf-colvis-toggle")
                    .forEach((checkbox) => {
                        checkbox.checked = true;
                        dt.column(Number(checkbox.dataset.colIdx)).visible(
                            true,
                            false,
                        );
                    });
                dt.columns.adjust().draw(false);
            });
        }
    }

    function openInlineEditor(cell, dt) {
        const gf = getHelper();
        if (cell.querySelector(".gf-editor-wrap")) {
            const existing = cell.querySelector("input, textarea");
            if (existing) {
                existing.focus();
            }
            return;
        }

        const field = cell.dataset.field || "";
        const current = cell.dataset.current || "";
        const url = cell.dataset.url || "";
        if (!url) {
            return;
        }

        cell.dataset.originalHtml = cell.innerHTML;
        const saveLabel = gf.escapeHtml(gf.gettext("Save"));
        const cancelLabel = gf.escapeHtml(gf.gettext("Cancel"));
        const clearLabel = gf.escapeHtml(gf.gettext("Clear"));

        let editorHtml = "";
        if (field === "notes") {
            editorHtml =
                `<div class="gf-editor-wrap gf-notes-editor">` +
                `<textarea class="form-control form-control-sm gf-editor-input mb-1" rows="2" maxlength="4096">${gf.escapeHtml(current)}</textarea>` +
                `<div class="d-flex gap-1 justify-content-end">` +
                `<button type="button" class="btn btn-success btn-sm gf-editor-save" title="${saveLabel}"><i class="fa-solid fa-check"></i></button>` +
                `<button type="button" class="btn btn-outline-secondary btn-sm gf-editor-cancel" title="${cancelLabel}"><i class="fa-solid fa-xmark"></i></button>` +
                `</div>` +
                `</div>`;
        } else if (field === "created_at" || field === "delivered_at") {
            const clearBtn =
                field === "delivered_at"
                    ? `<button type="button" class="btn btn-outline-danger gf-editor-clear" title="${clearLabel}"><i class="fa-solid fa-eraser"></i></button>`
                    : "";
            editorHtml =
                `<div class="input-group input-group-sm gf-editor-wrap gf-inline-input">` +
                `<input type="date" class="form-control gf-editor-input" value="${gf.escapeHtml(current)}" />` +
                `<button type="button" class="btn btn-success gf-editor-save" title="${saveLabel}"><i class="fa-solid fa-check"></i></button>` +
                `${clearBtn}` +
                `<button type="button" class="btn btn-outline-secondary gf-editor-cancel" title="${cancelLabel}"><i class="fa-solid fa-xmark"></i></button>` +
                `</div>`;
        } else if (field === "quantity") {
            editorHtml =
                `<div class="input-group input-group-sm gf-editor-wrap gf-inline-input-sm justify-content-end">` +
                `<input type="number" min="1" step="1" class="form-control gf-editor-input" value="${gf.escapeHtml(current)}" />` +
                `<button type="button" class="btn btn-success gf-editor-save" title="${saveLabel}"><i class="fa-solid fa-check"></i></button>` +
                `<button type="button" class="btn btn-outline-secondary gf-editor-cancel" title="${cancelLabel}"><i class="fa-solid fa-xmark"></i></button>` +
                `</div>`;
        } else if (field === "price" || field === "paid") {
            editorHtml =
                `<div class="input-group input-group-sm gf-editor-wrap gf-inline-input justify-content-end">` +
                `<input type="text" inputmode="decimal" class="form-control gf-editor-input" value="${gf.escapeHtml(current)}" />` +
                `<button type="button" class="btn btn-success gf-editor-save" title="${saveLabel}"><i class="fa-solid fa-check"></i></button>` +
                `<button type="button" class="btn btn-outline-secondary gf-editor-cancel" title="${cancelLabel}"><i class="fa-solid fa-xmark"></i></button>` +
                `</div>`;
        } else {
            const placeholder =
                field === "estimated_delivery_date"
                    ? gf.escapeHtml(gf.gettext("e.g. 2026-05-01"))
                    : "";
            editorHtml =
                `<div class="input-group input-group-sm gf-editor-wrap gf-inline-input">` +
                `<input type="text" maxlength="50" class="form-control gf-editor-input" placeholder="${placeholder}" value="${gf.escapeHtml(current)}" />` +
                `<button type="button" class="btn btn-success gf-editor-save" title="${saveLabel}"><i class="fa-solid fa-check"></i></button>` +
                `<button type="button" class="btn btn-outline-secondary gf-editor-cancel" title="${cancelLabel}"><i class="fa-solid fa-xmark"></i></button>` +
                `</div>`;
        }

        cell.innerHTML = editorHtml;
        const input = cell.querySelector(".gf-editor-input");
        if (input) {
            input.focus();
            if (typeof input.select === "function" && input.type !== "date") {
                input.select();
            }
        }
        dt.columns.adjust();
    }

    function cancelInlineEditor(cell) {
        if (cell.dataset.originalHtml !== undefined) {
            cell.innerHTML = cell.dataset.originalHtml;
            delete cell.dataset.originalHtml;
        }
    }

    async function saveInlineEditor(cell, dt, forcedValue = null) {
        const gf = getHelper();
        const field = cell.dataset.field || "";
        const url = cell.dataset.url || "";
        const input = cell.querySelector(".gf-editor-input");
        if (!url || (!input && forcedValue === null)) {
            return;
        }

        const raw = forcedValue !== null ? forcedValue : input.value.trim();

        let payloadValue = raw;

        if (field === "quantity") {
            const n = Number(raw);
            if (!Number.isInteger(n) || n < 1) {
                gf.showToast(
                    gf.gettext("Quantity must be at least 1"),
                    "danger",
                );
                if (input) input.focus();
                return;
            }
        } else if (field === "price" || field === "paid") {
            const normalized = raw.replace(/,/g, "");
            const n = Number(normalized);
            if (
                normalized === "" ||
                Number.isNaN(n) ||
                !Number.isFinite(n) ||
                n < 0
            ) {
                gf.showToast(
                    gf.gettext("Valid non-negative number is required"),
                    "danger",
                );
                if (input) input.focus();
                return;
            }
            payloadValue = normalized;
        }

        const controls = cell.querySelectorAll("input, textarea, button");
        controls.forEach((el) => {
            el.disabled = true;
        });
        cell.classList.add("gf-saving");

        const toastMap = {
            quantity: "orderQuantityUpdated",
            price: "orderPriceUpdated",
            paid: "orderPaidUpdated",
            created_at: "orderDateUpdated",
            delivered_at: "orderDeliveredAtUpdated",
            estimated_delivery_date: "orderEstimatedDateUpdated",
            notes: "orderNotesUpdated",
        };

        try {
            await gf.requestJson(url, { [field]: payloadValue }, "PATCH");
            gf.showToast(
                gf.t(toastMap[field] || "orderStatusUpdated"),
                "success",
            );
            dt.ajax.reload(null, false);
        } catch (err) {
            controls.forEach((el) => {
                el.disabled = false;
            });
            cell.classList.remove("gf-saving");
            gf.showToast(
                err.message || gf.gettext("Failed to update order"),
                "danger",
            );
            if (input) input.focus();
        }
    }

    function createRemoteTomSelect(selectEl, config) {
        if (!selectEl || typeof window.TomSelect !== "function") {
            return null;
        }
        let controller = null;
        return new window.TomSelect(selectEl, {
            valueField: "id",
            labelField: config.labelField,
            searchField: config.searchField,
            maxItems: 1,
            maxOptions: 25,
            preload: false,
            create: false,
            loadThrottle: 200,
            shouldLoad: (query) => query.trim().length >= 2,
            load: async (query, callback) => {
                if (!config.url) {
                    callback();
                    return;
                }
                if (controller) {
                    controller.abort();
                }
                controller = new AbortController();
                try {
                    const resp = await fetch(
                        `${config.url}?q=${encodeURIComponent(query.trim())}`,
                        {
                            credentials: "same-origin",
                            signal: controller.signal,
                        },
                    );
                    if (!resp.ok) {
                        callback();
                        return;
                    }
                    const data = await resp.json();
                    callback(data.results || []);
                } catch (_err) {
                    callback();
                }
            },
            render: config.render,
            onChange: config.onChange,
        });
    }

    function initCreateOrderModal(meta, dt) {
        const gf = getHelper();
        const modalEl = document.getElementById("gf-create-order-modal");
        const formEl = document.getElementById("gf-create-order-form");
        if (!modalEl || !formEl) {
            return;
        }

        const errorEl = document.getElementById("gf-create-error");
        const onBehalfEl = document.getElementById("gf-create-on-behalf");
        const userIdEl = document.getElementById("gf-create-user-id");
        const eveTypeIdEl = document.getElementById("gf-create-eve-type-id");

        const qtyEl = document.getElementById("gf-create-quantity");
        const priceEl = document.getElementById("gf-create-price");
        const paidEl = document.getElementById("gf-create-paid");
        const systemEl = document.getElementById("gf-create-system");
        const statusEl = document.getElementById("gf-create-status");
        const orderDateEl = document.getElementById("gf-create-order-date");
        const etaEl = document.getElementById("gf-create-eta");
        const deliveredAtEl = document.getElementById("gf-create-delivered-at");
        const depositTakenEl = document.getElementById(
            "gf-create-deposit-taken",
        );
        const notesEl = document.getElementById("gf-create-notes");
        const submitBtn = document.getElementById("gf-create-submit");

        const previewTotalEl = document.getElementById(
            "gf-create-preview-total",
        );
        const previewRemainingEl = document.getElementById(
            "gf-create-preview-remaining",
        );

        function showError(msg) {
            if (!errorEl) return;
            if (!msg) {
                errorEl.classList.add("d-none");
                errorEl.textContent = "";
            } else {
                errorEl.classList.remove("d-none");
                errorEl.textContent = msg;
            }
        }

        function updatePreview() {
            const qty = Math.max(0, parseInt(qtyEl.value || "0", 10) || 0);
            const price = Math.max(
                0,
                parseFloat((priceEl.value || "0").replace(/,/g, "")) || 0,
            );
            const paid = Math.max(
                0,
                parseFloat((paidEl.value || "0").replace(/,/g, "")) || 0,
            );
            const status = Number(statusEl.value || 0);

            const total = status === REJECTED_STATUS ? 0 : qty * price;
            const remaining = status === REJECTED_STATUS ? 0 : total - paid;

            if (previewTotalEl)
                previewTotalEl.textContent = gf.formatISK(total);
            if (previewRemainingEl)
                previewRemainingEl.textContent = gf.formatISK(remaining);
        }

        [qtyEl, priceEl, paidEl, statusEl].forEach((el) => {
            if (el) el.addEventListener("input", updatePreview);
            if (el) el.addEventListener("change", updatePreview);
        });

        const pilotSelect = createRemoteTomSelect(userIdEl, {
            url: meta.urls.lookupUsers,
            labelField: "character_name",
            searchField: ["character_name", "username"],
            render: {
                option: (item, escape) =>
                    `<div class="small"><strong>${escape(item.character_name)}</strong>` +
                    (item.username && item.username !== item.character_name
                        ? ` <span class="text-muted">(${escape(item.username)})</span>`
                        : "") +
                    `</div>`,
                item: (item, escape) =>
                    `<div>${escape(item.character_name)}</div>`,
                no_results: () =>
                    `<div class="no-results small text-muted">${gf.escapeHtml(gf.gettext("No matches found"))}</div>`,
            },
        });

        const itemSelect = createRemoteTomSelect(eveTypeIdEl, {
            url: meta.urls.lookupItems,
            labelField: "name",
            searchField: ["name", "group_name"],
            render: {
                option: (item, escape) =>
                    `<div class="d-flex justify-content-between align-items-center small">` +
                    `<span><strong>${escape(item.name)}</strong>` +
                    (item.group_name
                        ? ` <span class="text-muted">· ${escape(item.group_name)}</span>`
                        : "") +
                    `</span>` +
                    (item.in_store
                        ? `<span class="badge text-bg-info ms-2">${gf.escapeHtml(gf.gettext("In store"))}</span>`
                        : "") +
                    `</div>`,
                item: (item, escape) => `<div>${escape(item.name)}</div>`,
                no_results: () =>
                    `<div class="no-results small text-muted">${gf.escapeHtml(gf.gettext("No matches found"))}</div>`,
            },
            onChange: (value) => {
                if (!value || !itemSelect) return;
                const option = itemSelect.options[value];
                if (option && option.default_price) {
                    priceEl.value = option.default_price;
                    updatePreview();
                }
            },
        });

        if (onBehalfEl) {
            onBehalfEl.addEventListener("change", () => {
                const checked = onBehalfEl.checked;
                if (pilotSelect) {
                    if (checked) {
                        pilotSelect.clear(true);
                        pilotSelect.disable();
                    } else {
                        pilotSelect.enable();
                    }
                } else if (userIdEl) {
                    userIdEl.disabled = checked;
                }
            });
        }

        modalEl.addEventListener("show.bs.modal", () => {
            showError("");
            formEl.classList.remove("is-submitting");
            if (orderDateEl && !orderDateEl.value) {
                orderDateEl.value = new Date().toISOString().slice(0, 10);
            }
            updatePreview();
        });

        formEl.addEventListener("submit", async (event) => {
            event.preventDefault();
            event.stopPropagation();
            showError("");
            queueMicrotask(() => formEl.classList.remove("is-submitting"));

            const onBehalf = Boolean(onBehalfEl && onBehalfEl.checked);
            const selectedUserId = pilotSelect
                ? pilotSelect.getValue()
                : userIdEl.value;
            const selectedEveTypeId = itemSelect
                ? itemSelect.getValue()
                : eveTypeIdEl.value;

            if (!onBehalf && !selectedUserId) {
                formEl.classList.remove("is-submitting");
                showError(gf.gettext("Please select a pilot"));
                if (pilotSelect) pilotSelect.focus();
                return;
            }
            if (!selectedEveTypeId) {
                formEl.classList.remove("is-submitting");
                showError(gf.gettext("Please select an item"));
                if (itemSelect) itemSelect.focus();
                return;
            }

            const payload = {
                on_behalf: onBehalf,
                user_id: onBehalf ? null : Number(selectedUserId),
                eve_type_id: Number(selectedEveTypeId),
                quantity: Number(qtyEl.value || 1),
                price: priceEl.value,
                paid: paidEl.value || "0",
                deliverysystem_id: Number(systemEl.value),
                status: Number(statusEl.value),
                created_at: orderDateEl.value,
                estimated_delivery_date: etaEl.value,
                delivered_at: deliveredAtEl.value,
                deposit_taken_from_master: Boolean(depositTakenEl.checked),
                notes: notesEl.value,
            };

            submitBtn.disabled = true;
            try {
                await gf.requestJson(meta.urls.create, payload, "POST");
                gf.showToast(
                    gf.gettext("Order created successfully"),
                    "success",
                );
                formEl.reset();
                if (pilotSelect) {
                    pilotSelect.clear(true);
                    pilotSelect.enable();
                }
                if (itemSelect) {
                    itemSelect.clear(true);
                }
                if (
                    window.bootstrap &&
                    window.bootstrap.Modal &&
                    typeof window.bootstrap.Modal.getOrCreateInstance ===
                        "function"
                ) {
                    window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
                }
                dt.ajax.reload(null, false);
            } catch (err) {
                showError(err.message || gf.gettext("Failed to update order"));
            } finally {
                submitBtn.disabled = false;
                // Clear Alliance Auth's global form double-submit guard class
                formEl.classList.remove("is-submitting");
            }
        });
    }

    function initManageOrders() {
        const gf = getHelper();
        const tableEl = document.getElementById("table-manage-orders");
        if (!gf || !tableEl) {
            return;
        }

        const meta = readMeta();
        const ajaxUrl = tableEl.dataset.ajaxUrl;
        if (!ajaxUrl) {
            return;
        }

        let currentBucket = "active";
        try {
            const savedBucket = localStorage.getItem(BUCKET_STORAGE_KEY);
            if (
                savedBucket === "active" ||
                savedBucket === "completed" ||
                savedBucket === "all"
            ) {
                currentBucket = savedBucket;
            }
        } catch (_err) {
            // ignore storage errors
        }

        const selectedIds = new Set();

        const bucketTabsEl = document.getElementById("gf-bucket-tabs");
        const toolbarRowEl = document.getElementById("gf-toolbar-row");
        const toolbarControlsEl = document.getElementById(
            "gf-toolbar-controls",
        );
        const searchInputEl = document.getElementById("gf-search-input");
        const pageLengthEl = document.getElementById("gf-page-length");
        const filtersBtnEl = document.getElementById("gf-filters-btn");
        const filtersCountEl = document.getElementById("gf-filters-count");
        const filtersDoneEl = document.getElementById("gf-filters-done");
        const activeChipsEl = document.getElementById("gf-active-chips");
        const statusFilterEl = document.getElementById("gf-filter-status");
        const statusHintEl = document.getElementById("gf-filter-status-hint");
        const groupFilterEl = document.getElementById("gf-filter-group");
        const groupHintEl = document.getElementById("gf-filter-group-hint");
        const depositMasterFilterEl = document.getElementById(
            "gf-filter-deposit-master",
        );
        const depositMasterHintEl = document.getElementById(
            "gf-filter-deposit-master-hint",
        );
        const buildIdMinEl = document.getElementById("gf-filter-build-id-min");
        const buildIdMaxEl = document.getElementById("gf-filter-build-id-max");
        const orderFromEl = document.getElementById("gf-filter-order-from");
        const orderToEl = document.getElementById("gf-filter-order-to");
        const deliveryFromEl = document.getElementById(
            "gf-filter-delivery-from",
        );
        const deliveryToEl = document.getElementById("gf-filter-delivery-to");
        const resetFiltersBtn = document.getElementById("gf-filter-reset");
        const bulkBarEl = document.getElementById("gf-bulk-bar");
        const bulkCountEl = document.getElementById("gf-bulk-count");
        const bulkClearBtn = document.getElementById("gf-bulk-clear");

        function readNonNegativeIntInput(el) {
            if (!el) return "";
            const raw = el.value.trim();
            return /^\d+$/.test(raw) ? raw : "";
        }

        function readMultiFilter(containerEl) {
            if (!containerEl) {
                return { values: [], labels: [], active: false, total: 0 };
            }
            const inputs = Array.from(
                containerEl.querySelectorAll('input[type="checkbox"]'),
            );
            const checked = inputs.filter((el) => el.checked);
            const total = inputs.length;
            // All unchecked OR all checked both mean "All" (unfiltered)
            const active = checked.length > 0 && checked.length < total;
            const values = active ? checked.map((el) => el.value) : [];
            const labels = active
                ? checked.map((el) => {
                      const lbl = containerEl.querySelector(
                          `label[for="${CSS.escape(el.id)}"]`,
                      );
                      return (lbl ? lbl.textContent : el.value).trim();
                  })
                : [];
            return { values, labels, active, total };
        }

        function clearMultiFilter(containerEl) {
            if (!containerEl) return;
            containerEl
                .querySelectorAll('input[type="checkbox"]')
                .forEach((el) => {
                    el.checked = false;
                });
        }

        function updateMultiHint(hintEl, state) {
            if (!hintEl) return;
            if (state.active) {
                hintEl.textContent = gf.gettext("%(count)s selected", {
                    count: state.values.length,
                });
                hintEl.classList.remove("text-muted");
                hintEl.classList.add("text-primary", "fw-semibold");
            } else {
                hintEl.textContent = gf.gettext("All");
                hintEl.classList.add("text-muted");
                hintEl.classList.remove("text-primary", "fw-semibold");
            }
        }

        function formatMultiChipText(prefix, labels) {
            if (labels.length <= 2) {
                return `${prefix}: ${labels.join(", ")}`;
            }
            return `${prefix}: ${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
        }

        function layoutActiveFilterChips() {
            if (!toolbarRowEl || !activeChipsEl || !toolbarControlsEl) {
                return;
            }
            const children = Array.from(activeChipsEl.children);
            if (!children.length) {
                toolbarRowEl.classList.remove("gf-chips-wrapped");
                return;
            }
            if (window.innerWidth < 576) {
                toolbarRowEl.classList.add("gf-chips-wrapped");
                return;
            }
            const minSearchWidth = 220;
            const toolbarGaps = 16;
            const chipGap = 4;
            const rowWidth = toolbarRowEl.clientWidth;
            const controlsWidth = toolbarControlsEl.offsetWidth;
            const availableForChips =
                rowWidth - controlsWidth - minSearchWidth - toolbarGaps;
            const neededWidth =
                children.reduce(
                    (sum, el) =>
                        sum + Math.ceil(el.getBoundingClientRect().width),
                    0,
                ) +
                Math.max(0, children.length - 1) * chipGap;
            toolbarRowEl.classList.toggle(
                "gf-chips-wrapped",
                neededWidth > availableForChips,
            );
        }

        function renderActiveFilterChips() {
            const chips = [];
            const statusLabel = gf.gettext("Status");
            const statusState = readMultiFilter(statusFilterEl);
            updateMultiHint(statusHintEl, statusState);
            if (statusState.active) {
                chips.push({
                    key: "status",
                    text: formatMultiChipText(statusLabel, statusState.labels),
                    title: `${statusLabel}: ${statusState.labels.join(", ")}`,
                });
            }

            const groupLabel = gf.gettext("Group");
            const groupState = readMultiFilter(groupFilterEl);
            updateMultiHint(groupHintEl, groupState);
            if (groupState.active) {
                chips.push({
                    key: "group",
                    text: formatMultiChipText(groupLabel, groupState.labels),
                    title: `${groupLabel}: ${groupState.labels.join(", ")}`,
                });
            }

            const masterLabel = gf.gettext("Master Wallet");
            const masterFullLabel = gf.gettext(
                "Deposit Taken from Master Wallet",
            );
            const depositState = readMultiFilter(depositMasterFilterEl);
            updateMultiHint(depositMasterHintEl, depositState);
            if (depositState.active) {
                chips.push({
                    key: "deposit_master",
                    text: formatMultiChipText(masterLabel, depositState.labels),
                    title: `${masterFullLabel}: ${depositState.labels.join(", ")}`,
                });
            }

            const buildIdMin = readNonNegativeIntInput(buildIdMinEl);
            const buildIdMax = readNonNegativeIntInput(buildIdMaxEl);
            if (buildIdMin || buildIdMax) {
                let text;
                if (buildIdMin && buildIdMax) {
                    text = gf.gettext("Build ID: #%(min)s – #%(max)s", {
                        min: buildIdMin,
                        max: buildIdMax,
                    });
                } else if (buildIdMin) {
                    text = gf.gettext("Build ID: ≥ #%(min)s", {
                        min: buildIdMin,
                    });
                } else {
                    text = gf.gettext("Build ID: ≤ #%(max)s", {
                        max: buildIdMax,
                    });
                }
                chips.push({ key: "build_id", text, title: text });
            }

            if (
                (orderFromEl && orderFromEl.value) ||
                (orderToEl && orderToEl.value)
            ) {
                const from = orderFromEl?.value || "…";
                const to = orderToEl?.value || "…";
                const text = gf.gettext("Ordered: %(from)s – %(to)s", {
                    from,
                    to,
                });
                chips.push({ key: "order_date", text, title: text });
            }
            if (
                (deliveryFromEl && deliveryFromEl.value) ||
                (deliveryToEl && deliveryToEl.value)
            ) {
                const from = deliveryFromEl?.value || "…";
                const to = deliveryToEl?.value || "…";
                const text = gf.gettext("Delivered: %(from)s – %(to)s", {
                    from,
                    to,
                });
                chips.push({ key: "delivery_date", text, title: text });
            }

            if (filtersCountEl) {
                filtersCountEl.textContent = String(chips.length);
                filtersCountEl.classList.toggle("d-none", chips.length === 0);
            }
            if (filtersBtnEl) {
                filtersBtnEl.classList.toggle(
                    "btn-outline-primary",
                    chips.length > 0,
                );
                filtersBtnEl.classList.toggle(
                    "btn-outline-secondary",
                    chips.length === 0,
                );
            }

            if (activeChipsEl) {
                if (!chips.length) {
                    activeChipsEl.innerHTML = "";
                    activeChipsEl.classList.add("d-none");
                    activeChipsEl.classList.remove("d-flex");
                } else {
                    const removeFilterLabel = gf.escapeHtml(
                        gf.gettext("Remove filter"),
                    );
                    let html = chips
                        .map(
                            (chip) =>
                                `<span class="gf-filter-chip" title="${gf.escapeHtml(chip.title || chip.text)}">` +
                                `<span>${gf.escapeHtml(chip.text)}</span>` +
                                `<button type="button" class="gf-filter-chip-close" data-gf-clear-filter="${gf.escapeHtml(chip.key)}" aria-label="${removeFilterLabel}">&times;</button>` +
                                `</span>`,
                        )
                        .join("");
                    if (chips.length > 1) {
                        html += `<button type="button" class="btn btn-link btn-sm p-0 ms-1 text-decoration-none flex-shrink-0" data-gf-clear-filter="all">${gf.escapeHtml(gf.gettext("Clear all"))}</button>`;
                    }
                    activeChipsEl.innerHTML = html;
                    activeChipsEl.classList.remove("d-none");
                    activeChipsEl.classList.add("d-flex");
                }
            }
            layoutActiveFilterChips();
            requestAnimationFrame(sizeTableToViewport);
        }

        function syncBucketUi() {
            if (bucketTabsEl) {
                bucketTabsEl
                    .querySelectorAll("button[data-gf-bucket]")
                    .forEach((btn) => {
                        const isActive = btn.dataset.gfBucket === currentBucket;
                        btn.classList.toggle("active", isActive);
                        btn.classList.toggle("btn-primary", isActive);
                        btn.classList.toggle("btn-outline-primary", !isActive);
                    });
            }

            if (statusFilterEl) {
                const prevChecked = new Set(
                    Array.from(
                        statusFilterEl.querySelectorAll(
                            'input[type="checkbox"]:checked',
                        ),
                    ).map((el) => String(el.value)),
                );
                const filteredStatuses = meta.statuses.filter((st) => {
                    if (currentBucket === "active") {
                        return Number(st.value) < DELIVERED_STATUS;
                    }
                    if (currentBucket === "completed") {
                        return Number(st.value) >= DELIVERED_STATUS;
                    }
                    return true;
                });
                let opts = "";
                filteredStatuses.forEach((st) => {
                    const valStr = String(st.value);
                    const id = `gf-status-opt-${valStr}`;
                    const checkedAttr = prevChecked.has(valStr)
                        ? " checked"
                        : "";
                    opts +=
                        `<input type="checkbox" class="btn-check gf-filter-check" id="${gf.escapeHtml(id)}" value="${gf.escapeHtml(valStr)}" autocomplete="off"${checkedAttr} />` +
                        `<label class="btn btn-outline-secondary btn-sm gf-filter-opt" for="${gf.escapeHtml(id)}">${gf.escapeHtml(st.label)}</label>`;
                });
                statusFilterEl.innerHTML = opts;
            }
        }

        function sizeTableToViewport() {
            const container = tableEl.closest(".dt-container");
            if (!container) return;
            const scrollBody = container.querySelector(".dt-scroll-body");
            if (!scrollBody) return;

            const scrollParent =
                tableEl.closest(".overflow-auto") || document.documentElement;
            const isDoc = scrollParent === document.documentElement;
            const parentRect = isDoc
                ? { top: 0, bottom: window.innerHeight }
                : scrollParent.getBoundingClientRect();
            const parentScrollTop = isDoc
                ? window.scrollY
                : scrollParent.scrollTop;
            const parentHeight = isDoc
                ? window.innerHeight
                : scrollParent.clientHeight;

            const bodyRect = scrollBody.getBoundingClientRect();
            const bodyTopInParent =
                bodyRect.top - parentRect.top + parentScrollTop;

            const dtRows = container.querySelectorAll(
                ":scope > .dt-layout-row",
            );
            const footerRow =
                dtRows.length > 0 ? dtRows[dtRows.length - 1] : null;
            const footerHeight = footerRow
                ? footerRow.getBoundingClientRect().height
                : 42;

            // Leave room for footer row + bottom margin of Alliance Auth's .my-3 wrapper
            const available = Math.floor(
                parentHeight - bodyTopInParent - footerHeight - 28,
            );
            const maxHeight = Math.max(200, available);
            scrollBody.style.maxHeight = `${maxHeight}px`;
            dt.columns.adjust();
        }

        function syncBulkBar() {
            if (!bulkBarEl || !bulkCountEl) {
                return;
            }
            const count = selectedIds.size;
            bulkCountEl.textContent = String(count);
            if (count > 0) {
                bulkBarEl.classList.remove("d-none");
                bulkBarEl.classList.add("d-flex");
            } else {
                bulkBarEl.classList.add("d-none");
                bulkBarEl.classList.remove("d-flex");
            }
            requestAnimationFrame(sizeTableToViewport);
        }

        function syncSelectAllCheckbox() {
            const container = tableEl.closest(".dt-container") || tableEl;
            const selectAllInput = container.querySelector("#gf-select-all");
            if (!selectAllInput) return;
            const rowCheckboxes = Array.from(
                tableEl.querySelectorAll("tbody .gf-row-select"),
            );
            if (!rowCheckboxes.length) {
                selectAllInput.checked = false;
                selectAllInput.indeterminate = false;
                return;
            }
            const checkedCount = rowCheckboxes.filter(
                (cb) => cb.checked,
            ).length;
            selectAllInput.checked = checkedCount === rowCheckboxes.length;
            selectAllInput.indeterminate =
                checkedCount > 0 && checkedCount < rowCheckboxes.length;
        }

        syncBucketUi();

        const columns = buildColumns(meta, selectedIds);
        const dt = new DataTable(
            tableEl,
            gf.getDataTablesDefaults({
                responsive: false,
                scrollX: true,
                scrollY: "62vh",
                scrollCollapse: true,
                autoWidth: false,
                serverSide: true,
                processing: true,
                order: [[1, "desc"]],
                layout: {
                    topStart: null,
                    topEnd: null,
                    bottomStart: "info",
                    bottomEnd: "paging",
                },
                columns,
                createdRow: (rowEl, data) => {
                    if (Number(data.status) === REJECTED_STATUS) {
                        rowEl.classList.add("gf-row-rejected");
                    }
                },
                ajax: {
                    url: ajaxUrl,
                    data: (d) => {
                        const extra = {
                            scope: "all",
                            bucket: currentBucket,
                        };
                        const statusState = readMultiFilter(statusFilterEl);
                        if (statusState.active) {
                            extra.status_filter = statusState.values.join(",");
                        }
                        const groupState = readMultiFilter(groupFilterEl);
                        if (groupState.active) {
                            extra.group_filter = groupState.values.join(",");
                        }
                        const depositState = readMultiFilter(
                            depositMasterFilterEl,
                        );
                        if (depositState.active) {
                            extra.deposit_master_filter =
                                depositState.values.join(",");
                        }
                        const buildIdMin =
                            readNonNegativeIntInput(buildIdMinEl);
                        if (buildIdMin) {
                            extra.build_id_min = buildIdMin;
                        }
                        const buildIdMax =
                            readNonNegativeIntInput(buildIdMaxEl);
                        if (buildIdMax) {
                            extra.build_id_max = buildIdMax;
                        }
                        if (orderFromEl && orderFromEl.value) {
                            extra.order_date_from = orderFromEl.value;
                        }
                        if (orderToEl && orderToEl.value) {
                            extra.order_date_to = orderToEl.value;
                        }
                        if (deliveryFromEl && deliveryFromEl.value) {
                            extra.delivery_date_from = deliveryFromEl.value;
                        }
                        if (deliveryToEl && deliveryToEl.value) {
                            extra.delivery_date_to = deliveryToEl.value;
                        }
                        return gf.compactDataTablesParams(d, extra);
                    },
                },
            }),
        );

        dt.on("xhr.dt", (_e, _settings, json) => {
            if (json && json.summary) {
                updateSummaryBar(json.summary);
            }
        });

        dt.on("draw.dt", () => {
            syncSelectAllCheckbox();
            requestAnimationFrame(sizeTableToViewport);
        });

        setupColumnVisibilityMenu(dt);
        if (searchInputEl) {
            searchInputEl.value = dt.search() || "";
            const runSearch = debounce(() => {
                dt.search(searchInputEl.value.trim()).draw();
            }, 250);
            searchInputEl.addEventListener("input", runSearch);
            searchInputEl.addEventListener("search", () => {
                dt.search(searchInputEl.value.trim()).draw();
            });
        }
        if (pageLengthEl) {
            const currentLen = String(dt.page.len());
            if (
                Array.from(pageLengthEl.options).some(
                    (o) => o.value === currentLen,
                )
            ) {
                pageLengthEl.value = currentLen;
            }
            pageLengthEl.addEventListener("change", () => {
                dt.page.len(Number(pageLengthEl.value)).draw();
            });
        }
        renderActiveFilterChips();
        requestAnimationFrame(sizeTableToViewport);

        const debouncedResize = debounce(() => {
            layoutActiveFilterChips();
            sizeTableToViewport();
        }, 120);
        window.addEventListener("resize", debouncedResize);
        if (typeof ResizeObserver === "function") {
            const observedHost =
                tableEl.closest(".allianceauth-georgeforge") ||
                tableEl.parentElement;
            if (observedHost) {
                const ro = new ResizeObserver(debouncedResize);
                ro.observe(observedHost);
            }
        }

        if (bucketTabsEl) {
            bucketTabsEl.addEventListener("click", (event) => {
                const btn = event.target.closest("button[data-gf-bucket]");
                if (!btn) return;
                const nextBucket = btn.dataset.gfBucket;
                if (!nextBucket || nextBucket === currentBucket) return;
                currentBucket = nextBucket;
                try {
                    localStorage.setItem(BUCKET_STORAGE_KEY, currentBucket);
                } catch (_err) {
                    // ignore
                }
                selectedIds.clear();
                syncBulkBar();
                syncBucketUi();
                renderActiveFilterChips();
                dt.ajax.reload();
            });
        }

        [
            statusFilterEl,
            groupFilterEl,
            depositMasterFilterEl,
            orderFromEl,
            orderToEl,
            deliveryFromEl,
            deliveryToEl,
        ].forEach((el) => {
            if (el) {
                el.addEventListener("change", () => {
                    renderActiveFilterChips();
                    dt.ajax.reload();
                });
            }
        });

        let lastBuildIdFilter = `${readNonNegativeIntInput(buildIdMinEl)}|${readNonNegativeIntInput(buildIdMaxEl)}`;
        function applyBuildIdFilter() {
            const nextKey = `${readNonNegativeIntInput(buildIdMinEl)}|${readNonNegativeIntInput(buildIdMaxEl)}`;
            if (nextKey === lastBuildIdFilter) {
                return;
            }
            lastBuildIdFilter = nextKey;
            renderActiveFilterChips();
            dt.ajax.reload();
        }
        const debouncedBuildIdFilter = debounce(applyBuildIdFilter, 250);
        [buildIdMinEl, buildIdMaxEl].forEach((el) => {
            if (el) {
                el.addEventListener("input", debouncedBuildIdFilter);
                el.addEventListener("change", applyBuildIdFilter);
            }
        });

        function resetAllFilters() {
            clearMultiFilter(statusFilterEl);
            clearMultiFilter(groupFilterEl);
            clearMultiFilter(depositMasterFilterEl);
            [
                buildIdMinEl,
                buildIdMaxEl,
                orderFromEl,
                orderToEl,
                deliveryFromEl,
                deliveryToEl,
            ].forEach((el) => {
                if (el) el.value = "";
            });
            lastBuildIdFilter = "|";
            if (searchInputEl) {
                searchInputEl.value = "";
            }
            renderActiveFilterChips();
            dt.search("").draw();
        }

        const exportCsvBtn = document.getElementById("gf-export-csv");
        if (exportCsvBtn && meta.urls.exportCsv) {
            exportCsvBtn.addEventListener("click", () => {
                const params = new URLSearchParams();
                params.set("bucket", currentBucket);
                const statusState = readMultiFilter(statusFilterEl);
                if (statusState.active) {
                    params.set("status_filter", statusState.values.join(","));
                }
                const groupState = readMultiFilter(groupFilterEl);
                if (groupState.active) {
                    params.set("group_filter", groupState.values.join(","));
                }
                const depositState = readMultiFilter(depositMasterFilterEl);
                if (depositState.active) {
                    params.set(
                        "deposit_master_filter",
                        depositState.values.join(","),
                    );
                }
                const buildIdMin = readNonNegativeIntInput(buildIdMinEl);
                if (buildIdMin) {
                    params.set("build_id_min", buildIdMin);
                }
                const buildIdMax = readNonNegativeIntInput(buildIdMaxEl);
                if (buildIdMax) {
                    params.set("build_id_max", buildIdMax);
                }
                if (orderFromEl && orderFromEl.value) {
                    params.set("order_date_from", orderFromEl.value);
                }
                if (orderToEl && orderToEl.value) {
                    params.set("order_date_to", orderToEl.value);
                }
                if (deliveryFromEl && deliveryFromEl.value) {
                    params.set("delivery_date_from", deliveryFromEl.value);
                }
                if (deliveryToEl && deliveryToEl.value) {
                    params.set("delivery_date_to", deliveryToEl.value);
                }
                const searchVal = (
                    (searchInputEl && searchInputEl.value) ||
                    dt.search() ||
                    ""
                ).trim();
                if (searchVal) {
                    params.set("search[value]", searchVal);
                }
                const currentOrder = dt.order() || [];
                currentOrder.forEach((entry, idx) => {
                    const colIdx = Number(entry[0]);
                    const dir = String(entry[1] || "asc");
                    params.set(`order[${idx}][column]`, String(colIdx));
                    params.set(`order[${idx}][dir]`, dir);
                    const dataSrc = dt.column(colIdx).dataSrc();
                    if (typeof dataSrc === "string") {
                        params.set(`columns[${colIdx}][data]`, dataSrc);
                    }
                });
                window.location.assign(
                    `${meta.urls.exportCsv}?${params.toString()}`,
                );
            });
        }

        if (resetFiltersBtn) {
            resetFiltersBtn.addEventListener("click", resetAllFilters);
        }

        if (filtersDoneEl && filtersBtnEl) {
            filtersDoneEl.addEventListener("click", () => {
                if (
                    window.bootstrap &&
                    window.bootstrap.Dropdown &&
                    typeof window.bootstrap.Dropdown.getOrCreateInstance ===
                        "function"
                ) {
                    window.bootstrap.Dropdown.getOrCreateInstance(
                        filtersBtnEl,
                    ).hide();
                }
            });
        }

        if (activeChipsEl) {
            activeChipsEl.addEventListener("click", (event) => {
                const btn = event.target.closest(
                    "button[data-gf-clear-filter]",
                );
                if (!btn) return;
                const key = btn.dataset.gfClearFilter;
                if (key === "all") {
                    resetAllFilters();
                    return;
                }
                if (key === "status") {
                    clearMultiFilter(statusFilterEl);
                } else if (key === "group") {
                    clearMultiFilter(groupFilterEl);
                } else if (key === "deposit_master") {
                    clearMultiFilter(depositMasterFilterEl);
                } else if (key === "build_id") {
                    if (buildIdMinEl) buildIdMinEl.value = "";
                    if (buildIdMaxEl) buildIdMaxEl.value = "";
                    lastBuildIdFilter = "|";
                } else if (key === "order_date") {
                    if (orderFromEl) orderFromEl.value = "";
                    if (orderToEl) orderToEl.value = "";
                } else if (key === "delivery_date") {
                    if (deliveryFromEl) deliveryFromEl.value = "";
                    if (deliveryToEl) deliveryToEl.value = "";
                }
                renderActiveFilterChips();
                dt.ajax.reload();
            });
        }

        const tableWrapper = tableEl.closest(".dt-container") || tableEl;

        tableWrapper.addEventListener("change", async (event) => {
            const target = event.target;

            if (
                target instanceof HTMLInputElement &&
                target.id === "gf-select-all"
            ) {
                const checked = target.checked;
                tableEl
                    .querySelectorAll("tbody .gf-row-select")
                    .forEach((cb) => {
                        cb.checked = checked;
                        const id = Number(cb.value);
                        if (checked) {
                            selectedIds.add(id);
                        } else {
                            selectedIds.delete(id);
                        }
                    });
                syncBulkBar();
                syncSelectAllCheckbox();
                return;
            }

            if (
                target instanceof HTMLInputElement &&
                target.classList.contains("gf-row-select")
            ) {
                const id = Number(target.value);
                if (target.checked) {
                    selectedIds.add(id);
                } else {
                    selectedIds.delete(id);
                }
                syncBulkBar();
                syncSelectAllCheckbox();
                return;
            }

            if (
                target instanceof HTMLInputElement &&
                target.classList.contains("gf-edit-deposit-taken")
            ) {
                const url = target.dataset.url;
                if (!url) return;
                const nextVal = target.checked;
                target.disabled = true;
                try {
                    await gf.requestJson(
                        url,
                        { deposit_taken_from_master: nextVal },
                        "PATCH",
                    );
                    gf.showToast(
                        gf.gettext("Deposit status updated successfully"),
                        "success",
                    );
                    dt.ajax.reload(null, false);
                } catch (err) {
                    target.checked = !nextVal;
                    target.disabled = false;
                    gf.showToast(
                        err.message || gf.gettext("Failed to update order"),
                        "danger",
                    );
                }
                return;
            }

            if (!(target instanceof HTMLSelectElement)) {
                return;
            }

            if (target.classList.contains("gf-edit-status")) {
                const url = target.dataset.url;
                const prev = target.dataset.current || "";
                const next = target.value;
                if (!url || !next || next === prev) return;
                target.disabled = true;
                target.classList.add("gf-saving");
                try {
                    await gf.requestJson(
                        url,
                        { status: Number(next) },
                        "PATCH",
                    );
                    target.dataset.current = next;
                    gf.showToast(
                        gf.gettext("Status updated successfully"),
                        "success",
                    );
                    dt.ajax.reload(null, false);
                } catch (err) {
                    target.value = prev;
                    target.disabled = false;
                    target.classList.remove("gf-saving");
                    gf.showToast(
                        err.message || gf.gettext("Failed to update order"),
                        "danger",
                    );
                }
                return;
            }

            if (target.classList.contains("gf-edit-system")) {
                const url = target.dataset.url;
                const prev = target.dataset.current || "";
                const next = target.value;
                if (!url || !next || next === prev) return;
                target.disabled = true;
                target.classList.add("gf-saving");
                try {
                    await gf.requestJson(
                        url,
                        { deliverysystem_id: Number(next) },
                        "PATCH",
                    );
                    target.dataset.current = next;
                    gf.showToast(
                        gf.gettext("Delivery system updated successfully"),
                        "success",
                    );
                    dt.ajax.reload(null, false);
                } catch (err) {
                    target.value = prev;
                    target.disabled = false;
                    target.classList.remove("gf-saving");
                    gf.showToast(
                        err.message || gf.gettext("Failed to update order"),
                        "danger",
                    );
                }
            }
        });

        tableWrapper.addEventListener("click", (event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;

            const saveBtn = target.closest(".gf-editor-save");
            if (saveBtn) {
                const cell = saveBtn.closest(".gf-inline-cell");
                if (cell) saveInlineEditor(cell, dt);
                return;
            }

            const clearBtn = target.closest(".gf-editor-clear");
            if (clearBtn) {
                const cell = clearBtn.closest(".gf-inline-cell");
                if (cell) saveInlineEditor(cell, dt, "");
                return;
            }

            const cancelBtn = target.closest(".gf-editor-cancel");
            if (cancelBtn) {
                const cell = cancelBtn.closest(".gf-inline-cell");
                if (cell) cancelInlineEditor(cell);
                return;
            }

            // Full-cell click target: clicking anywhere in an editable <td> opens its editor
            const editableTd = target.closest("td.gf-editable-td");
            if (editableTd) {
                if (target.closest(".gf-editor-wrap")) {
                    return;
                }
                const cell = editableTd.querySelector(".gf-inline-cell");
                if (cell) openInlineEditor(cell, dt);
            }
        });

        tableWrapper.addEventListener("keydown", (event) => {
            const target = event.target;
            if (
                !(
                    target instanceof HTMLInputElement ||
                    target instanceof HTMLTextAreaElement
                ) ||
                !target.classList.contains("gf-editor-input")
            ) {
                return;
            }
            const cell = target.closest(".gf-inline-cell");
            if (!cell) return;

            if (event.key === "Escape") {
                event.preventDefault();
                cancelInlineEditor(cell);
                return;
            }
            if (target instanceof HTMLTextAreaElement) {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    saveInlineEditor(cell, dt);
                }
            } else if (event.key === "Enter") {
                event.preventDefault();
                saveInlineEditor(cell, dt);
            }
        });

        // Bulk actions
        async function runBulkUpdate(field, value) {
            if (!selectedIds.size || !meta.urls.bulkUpdate) {
                return;
            }
            try {
                const data = await gf.requestJson(
                    meta.urls.bulkUpdate,
                    {
                        order_ids: Array.from(selectedIds),
                        field,
                        value,
                    },
                    "POST",
                );
                gf.showToast(
                    gf.gettext("Updated %(count)s order(s)", {
                        count: data.updated,
                    }),
                    "success",
                );
                selectedIds.clear();
                syncBulkBar();
                dt.ajax.reload(null, false);
            } catch (err) {
                gf.showToast(
                    err.message || gf.gettext("Failed to update order"),
                    "danger",
                );
            }
        }

        if (bulkClearBtn) {
            bulkClearBtn.addEventListener("click", () => {
                selectedIds.clear();
                tableEl
                    .querySelectorAll("tbody .gf-row-select")
                    .forEach((cb) => {
                        cb.checked = false;
                    });
                syncBulkBar();
                syncSelectAllCheckbox();
            });
        }

        if (bulkBarEl) {
            bulkBarEl
                .querySelectorAll("button[data-gf-bulk-deposit-taken]")
                .forEach((btn) => {
                    btn.addEventListener("click", () => {
                        runBulkUpdate(
                            "deposit_taken_from_master",
                            btn.dataset.gfBulkDepositTaken === "true",
                        );
                    });
                });

            const bulkStatusApply = document.getElementById(
                "gf-bulk-status-apply",
            );
            const bulkStatusSelect = document.getElementById("gf-bulk-status");
            if (bulkStatusApply && bulkStatusSelect) {
                bulkStatusApply.addEventListener("click", () => {
                    const val = bulkStatusSelect.value;
                    if (!val) return;
                    runBulkUpdate("status", Number(val));
                });
            }

            const bulkDeliveredApply = document.getElementById(
                "gf-bulk-delivered-apply",
            );
            const bulkDeliveredInput = document.getElementById(
                "gf-bulk-delivered-at",
            );
            if (bulkDeliveredApply && bulkDeliveredInput) {
                bulkDeliveredApply.addEventListener("click", () => {
                    if (!bulkDeliveredInput.value) return;
                    runBulkUpdate("delivered_at", bulkDeliveredInput.value);
                });
            }
        }

        initCreateOrderModal(meta, dt);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initManageOrders);
    } else {
        initManageOrders();
    }
})();
