(function () {
    "use strict";

    const STATUS_BADGE_CLASSES = {
        10: "text-bg-secondary",
        20: "text-bg-warning",
        25: "text-bg-info",
        30: "text-bg-primary",
        35: "text-bg-primary",
        40: "text-bg-info",
        50: "text-bg-success",
        60: "text-bg-danger",
    };

    const tablesByBucket = new Map();

    function getHelper() {
        return window.georgeforge;
    }

    function readOrdersMeta() {
        const metaEl = document.getElementById("georgeforge-orders-meta");
        if (!metaEl) {
            return { statuses: [], deliverySystems: [] };
        }
        try {
            const parsed = JSON.parse(metaEl.textContent || "{}");
            return {
                statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
                deliverySystems: Array.isArray(parsed.deliverySystems)
                    ? parsed.deliverySystems
                    : [],
            };
        } catch (_err) {
            return { statuses: [], deliverySystems: [] };
        }
    }

    function registerTable(bucket, dt) {
        if (!bucket) {
            return;
        }
        if (!tablesByBucket.has(bucket)) {
            tablesByBucket.set(bucket, []);
        }
        tablesByBucket.get(bucket).push(dt);
    }

    function reloadBucket(bucket) {
        const tables = tablesByBucket.get(bucket);
        if (!tables) {
            return;
        }
        tables.forEach((dt) => {
            dt.ajax.reload(null, false);
        });
    }

    async function postOrderUpdate(url, value) {
        const gf = getHelper();
        const response = await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-CSRFToken": gf.getCsrfToken(),
                "X-Requested-With": "XMLHttpRequest",
            },
            body: new URLSearchParams({ value: String(value) }),
        });

        let data = null;
        try {
            data = await response.json();
        } catch (_err) {
            data = null;
        }

        if (!response.ok || !data || !data.success) {
            const message = (data && data.error) || gf.t("orderUpdateFailed");
            throw new Error(message);
        }

        return data;
    }

    function renderDeliverySystemCell(row, editable, deliverySystems) {
        const gf = getHelper();
        const url = row.urls && row.urls.system ? row.urls.system : "";

        if (!editable || !url) {
            return gf.escapeHtml(row.delivery_system_name);
        }

        const currentId = String(row.delivery_system_id ?? "");
        const hasCurrent = deliverySystems.some(
            (ds) => String(ds.id) === currentId,
        );

        let optionsHtml = "";
        if (!hasCurrent && currentId !== "") {
            optionsHtml +=
                `<option value="${gf.escapeHtml(currentId)}" selected>` +
                `${gf.escapeHtml(row.delivery_system_name)}` +
                `</option>`;
        }

        deliverySystems.forEach((ds) => {
            const dsId = String(ds.id);
            const selectedAttr = dsId === currentId ? " selected" : "";
            optionsHtml +=
                `<option value="${gf.escapeHtml(dsId)}"${selectedAttr}>` +
                `${gf.escapeHtml(ds.name)}` +
                `</option>`;
        });

        return (
            `<select class="form-select form-select-sm gf-inline-select gf-edit-system"` +
            ` data-url="${gf.escapeHtml(url)}"` +
            ` data-current="${gf.escapeHtml(currentId)}">` +
            `${optionsHtml}` +
            `</select>`
        );
    }

    function renderPaidHeaderDisplay(paid, totalcost) {
        const gf = getHelper();
        const editLabel = gf.escapeHtml(gf.t("orderEdit"));
        const text =
            `${gf.escapeHtml(gf.formatNumber(paid))} / ` +
            `${gf.escapeHtml(gf.formatISK(totalcost))}`;

        return (
            `<span class="gf-paid-display gf-editable-cell px-1 fw-semibold" title="${editLabel}">` +
            `${text}` +
            `</span>` +
            `<button type="button"` +
            ` class="btn btn-link btn-sm p-0 ms-1 gf-edit-paid-btn gf-edit-btn"` +
            ` aria-label="${editLabel}"` +
            ` title="${editLabel}">` +
            `<i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>` +
            `</button>`
        );
    }

    function renderPaidCell(row, editable) {
        const gf = getHelper();
        const paidNum = parseFloat(row.paid || "0");
        const depositNum = parseFloat(row.deposit || "0");
        const discountNum = parseFloat(row.discount_amount || "0");
        const discountLabel = row.discount_label || "";

        let discountHtml = "";
        if (!Number.isNaN(discountNum) && discountNum > 0) {
            const labelPart = discountLabel
                ? ` (${gf.escapeHtml(discountLabel)})`
                : "";
            discountHtml =
                `<div class="small text-success">` +
                `${gf.escapeHtml(gf.t("orderDiscount"))}: -${gf.escapeHtml(gf.formatISK(discountNum))}${labelPart}` +
                `</div>`;
        }

        const url = row.urls && row.urls.paid ? row.urls.paid : "";
        if (editable && url) {
            let depositHtml = "";
            if (
                !Number.isNaN(depositNum) &&
                !Number.isNaN(paidNum) &&
                depositNum > paidNum
            ) {
                depositHtml =
                    `<div class="small text-warning">` +
                    `(${gf.escapeHtml(gf.t("orderDeposit"))}: ${gf.escapeHtml(gf.formatISK(depositNum))})` +
                    `</div>`;
            }

            return (
                `<div class="gf-paid-cell"` +
                ` data-url="${gf.escapeHtml(url)}"` +
                ` data-paid="${gf.escapeHtml(row.paid)}"` +
                ` data-totalcost="${gf.escapeHtml(row.totalcost)}"` +
                ` data-deposit="${gf.escapeHtml(row.deposit)}"` +
                ` data-discount-amount="${gf.escapeHtml(row.discount_amount)}"` +
                ` data-discount-label="${gf.escapeHtml(discountLabel)}">` +
                `<div class="gf-paid-header d-inline-flex align-items-center justify-content-end">` +
                `${renderPaidHeaderDisplay(row.paid, row.totalcost)}` +
                `</div>` +
                `${discountHtml}` +
                `${depositHtml}` +
                `</div>`
            );
        }

        let depositDueHtml = "";
        if (
            !Number.isNaN(depositNum) &&
            !Number.isNaN(paidNum) &&
            depositNum > paidNum &&
            Number(row.status) === 20
        ) {
            depositDueHtml =
                `<div class="small fw-bold text-warning">` +
                `${gf.escapeHtml(gf.t("orderDepositDue"))}: ${gf.escapeHtml(gf.formatISK(depositNum))}` +
                `</div>`;
        }

        return (
            `<div>` +
            `<span>${gf.escapeHtml(gf.formatNumber(row.paid))} / ${gf.escapeHtml(gf.formatISK(row.totalcost))}</span>` +
            `${discountHtml}` +
            `${depositDueHtml}` +
            `</div>`
        );
    }

    function renderStatusCell(row, editable, statuses) {
        const gf = getHelper();
        const url = row.urls && row.urls.status ? row.urls.status : "";

        if (!editable || !url) {
            const badgeClass =
                STATUS_BADGE_CLASSES[Number(row.status)] || "text-bg-secondary";
            return (
                `<span class="badge ${badgeClass}">` +
                `${gf.escapeHtml(row.status_display)}` +
                `</span>`
            );
        }

        const currentStatus = String(row.status ?? "");
        const hasCurrent = statuses.some(
            (st) => String(st.value) === currentStatus,
        );

        let optionsHtml = "";
        if (!hasCurrent && currentStatus !== "") {
            optionsHtml +=
                `<option value="${gf.escapeHtml(currentStatus)}" selected>` +
                `${gf.escapeHtml(row.status_display)}` +
                `</option>`;
        }

        statuses.forEach((st) => {
            const val = String(st.value);
            const selectedAttr = val === currentStatus ? " selected" : "";
            optionsHtml +=
                `<option value="${gf.escapeHtml(val)}"${selectedAttr}>` +
                `${gf.escapeHtml(st.label)}` +
                `</option>`;
        });

        return (
            `<select class="form-select form-select-sm gf-inline-select gf-edit-status"` +
            ` data-url="${gf.escapeHtml(url)}"` +
            ` data-current="${gf.escapeHtml(currentStatus)}"` +
            ` aria-label="${gf.escapeHtml(gf.t("orderFilterStatus"))}">` +
            `${optionsHtml}` +
            `</select>`
        );
    }

    function renderEtaHeaderDisplay(value) {
        const gf = getHelper();
        const editLabel = gf.escapeHtml(gf.t("orderEdit"));
        const textHtml =
            value && value.trim() !== ""
                ? gf.escapeHtml(value)
                : `<span class="text-muted">-</span>`;

        return (
            `<span class="gf-eta-display gf-editable-cell px-1" title="${editLabel}">` +
            `${textHtml}` +
            `</span>` +
            `<button type="button"` +
            ` class="btn btn-link btn-sm p-0 ms-1 gf-edit-eta-btn gf-edit-btn"` +
            ` aria-label="${editLabel}"` +
            ` title="${editLabel}">` +
            `<i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>` +
            `</button>`
        );
    }

    function renderEtaCell(row, editable) {
        const gf = getHelper();
        const currentVal = row.estimated_delivery_date || "";
        const url =
            row.urls && row.urls.estimated_date ? row.urls.estimated_date : "";

        if (!editable || !url) {
            return currentVal.trim() !== ""
                ? gf.escapeHtml(currentVal)
                : `<span class="text-muted">-</span>`;
        }

        return (
            `<div class="gf-eta-cell"` +
            ` data-url="${gf.escapeHtml(url)}"` +
            ` data-current="${gf.escapeHtml(currentVal)}">` +
            `<div class="gf-eta-header d-inline-flex align-items-center">` +
            `${renderEtaHeaderDisplay(currentVal)}` +
            `</div>` +
            `</div>`
        );
    }

    function buildColumns(options, meta) {
        const gf = getHelper();
        const { showCharacter, showEstimatedDelivery, showNotes, editable } =
            options;

        const columns = [
            {
                data: "id",
                responsivePriority: 1,
                render: (_data, _type, row) => gf.escapeHtml(row.id),
            },
        ];

        if (showCharacter) {
            columns.push({
                data: "character_name",
                responsivePriority: 2,
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.escapeHtml(row.character_name)
                        : row.character_name,
            });
        }

        columns.push(
            {
                data: "eve_type_name",
                responsivePriority: 1,
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.renderEveTypeHtml(
                              row.icon_url,
                              row.pip_url,
                              row.eve_type_name,
                              24,
                          )
                        : row.eve_type_name,
            },
            {
                data: "quantity",
                className: "text-end",
                render: (_data, _type, row) => gf.escapeHtml(row.quantity),
            },
            {
                data: "delivery_system_name",
                render: (_data, type, row) =>
                    type === "display"
                        ? renderDeliverySystemCell(
                              row,
                              editable,
                              meta.deliverySystems,
                          )
                        : row.delivery_system_name,
            },
            {
                data: "paid",
                className: "text-end",
                render: (_data, type, row) =>
                    type === "display"
                        ? renderPaidCell(row, editable)
                        : row.paid,
            },
            {
                data: "status",
                responsivePriority: 2,
                render: (_data, type, row) =>
                    type === "display"
                        ? renderStatusCell(row, editable, meta.statuses)
                        : row.status_display,
            },
        );

        if (showEstimatedDelivery) {
            columns.push({
                data: "estimated_delivery_date",
                render: (_data, type, row) =>
                    type === "display"
                        ? renderEtaCell(row, editable)
                        : row.estimated_delivery_date || "",
            });
        }

        if (showNotes) {
            columns.push({
                data: "notes",
                orderable: false,
                render: (_data, type, row) =>
                    type === "display"
                        ? `<div class="gf-notes-cell">${gf.escapeHtml(row.notes || "")}</div>`
                        : row.notes || "",
            });
        }

        return columns;
    }

    function openPaidEditor(cell) {
        const gf = getHelper();
        const header = cell.querySelector(".gf-paid-header");
        if (!header || header.querySelector(".gf-paid-input")) {
            const existing = header && header.querySelector(".gf-paid-input");
            if (existing) {
                existing.focus();
            }
            return;
        }

        const currentPaid = cell.dataset.paid || "0";
        const saveLabel = gf.escapeHtml(gf.t("orderSave"));
        const cancelLabel = gf.escapeHtml(gf.t("orderCancel"));

        header.innerHTML =
            `<div class="input-group input-group-sm gf-inline-input justify-content-end">` +
            `<input type="number" step="0.01" min="0" class="form-control gf-paid-input" value="${gf.escapeHtml(currentPaid)}" />` +
            `<button type="button" class="btn btn-success gf-paid-save" aria-label="${saveLabel}" title="${saveLabel}">` +
            `<i class="fa-solid fa-check" aria-hidden="true"></i>` +
            `</button>` +
            `<button type="button" class="btn btn-outline-secondary gf-paid-cancel" aria-label="${cancelLabel}" title="${cancelLabel}">` +
            `<i class="fa-solid fa-xmark" aria-hidden="true"></i>` +
            `</button>` +
            `</div>`;

        const input = header.querySelector(".gf-paid-input");
        if (input) {
            input.focus();
            input.select();
        }
    }

    function cancelPaidEditor(cell) {
        const header = cell.querySelector(".gf-paid-header");
        if (!header) {
            return;
        }
        header.classList.remove("gf-saving");
        header.innerHTML = renderPaidHeaderDisplay(
            cell.dataset.paid || "0",
            cell.dataset.totalcost || "0",
        );
    }

    async function savePaidEditor(cell, dt) {
        const gf = getHelper();
        const header = cell.querySelector(".gf-paid-header");
        const input = cell.querySelector(".gf-paid-input");
        if (!header || !input) {
            return;
        }

        const raw = input.value.trim();
        const parsed = Number(raw);
        if (raw === "" || Number.isNaN(parsed) || !Number.isFinite(parsed)) {
            gf.showToast(gf.t("orderPaidInvalid"), "danger");
            input.focus();
            return;
        }
        if (parsed < 0) {
            gf.showToast(gf.t("orderPaidNegative"), "danger");
            input.focus();
            return;
        }

        const url = cell.dataset.url;
        if (!url) {
            return;
        }

        const controls = header.querySelectorAll("input, button");
        controls.forEach((el) => {
            el.disabled = true;
        });
        header.classList.add("gf-saving");

        try {
            await postOrderUpdate(url, raw);
            gf.showToast(gf.t("orderPaidUpdated"), "success");
            dt.ajax.reload(null, false);
        } catch (err) {
            controls.forEach((el) => {
                el.disabled = false;
            });
            header.classList.remove("gf-saving");
            gf.showToast(err.message || gf.t("orderUpdateFailed"), "danger");
            input.focus();
        }
    }

    function openEtaEditor(cell) {
        const gf = getHelper();
        const header = cell.querySelector(".gf-eta-header");
        if (!header || header.querySelector(".gf-eta-input")) {
            const existing = header && header.querySelector(".gf-eta-input");
            if (existing) {
                existing.focus();
            }
            return;
        }

        const currentVal = cell.dataset.current || "";
        const placeholder = gf.escapeHtml(
            gf.t("orderEstimatedDatePlaceholder"),
        );
        const saveLabel = gf.escapeHtml(gf.t("orderSave"));
        const cancelLabel = gf.escapeHtml(gf.t("orderCancel"));

        header.innerHTML =
            `<div class="input-group input-group-sm gf-inline-input">` +
            `<input type="text" maxlength="50" class="form-control gf-eta-input" placeholder="${placeholder}" value="${gf.escapeHtml(currentVal)}" />` +
            `<button type="button" class="btn btn-success gf-eta-save" aria-label="${saveLabel}" title="${saveLabel}">` +
            `<i class="fa-solid fa-check" aria-hidden="true"></i>` +
            `</button>` +
            `<button type="button" class="btn btn-outline-secondary gf-eta-cancel" aria-label="${cancelLabel}" title="${cancelLabel}">` +
            `<i class="fa-solid fa-xmark" aria-hidden="true"></i>` +
            `</button>` +
            `</div>`;

        const input = header.querySelector(".gf-eta-input");
        if (input) {
            input.focus();
            input.select();
        }
    }

    function cancelEtaEditor(cell) {
        const header = cell.querySelector(".gf-eta-header");
        if (!header) {
            return;
        }
        header.classList.remove("gf-saving");
        header.innerHTML = renderEtaHeaderDisplay(cell.dataset.current || "");
    }

    async function saveEtaEditor(cell, dt) {
        const gf = getHelper();
        const header = cell.querySelector(".gf-eta-header");
        const input = cell.querySelector(".gf-eta-input");
        if (!header || !input) {
            return;
        }

        const url = cell.dataset.url;
        if (!url) {
            return;
        }

        const controls = header.querySelectorAll("input, button");
        controls.forEach((el) => {
            el.disabled = true;
        });
        header.classList.add("gf-saving");

        try {
            await postOrderUpdate(url, input.value.trim());
            gf.showToast(gf.t("orderEstimatedDateUpdated"), "success");
            dt.ajax.reload(null, false);
        } catch (err) {
            controls.forEach((el) => {
                el.disabled = false;
            });
            header.classList.remove("gf-saving");
            gf.showToast(err.message || gf.t("orderUpdateFailed"), "danger");
            input.focus();
        }
    }

    function bindEditableHandlers(tableEl, dt, bucket) {
        const gf = getHelper();

        tableEl.addEventListener("change", async (event) => {
            const target = event.target;
            if (!(target instanceof HTMLSelectElement)) {
                return;
            }

            if (target.classList.contains("gf-edit-system")) {
                const url = target.dataset.url;
                const previous = target.dataset.current || "";
                const nextValue = target.value;

                if (!nextValue) {
                    gf.showToast(gf.t("orderSystemRequired"), "danger");
                    target.value = previous;
                    return;
                }
                if (!url || nextValue === previous) {
                    return;
                }

                target.disabled = true;
                target.classList.add("gf-saving");

                try {
                    await postOrderUpdate(url, nextValue);
                    target.dataset.current = nextValue;
                    gf.showToast(gf.t("orderSystemUpdated"), "success");
                    dt.ajax.reload(null, false);
                } catch (err) {
                    target.value = previous;
                    target.disabled = false;
                    target.classList.remove("gf-saving");
                    gf.showToast(
                        err.message || gf.t("orderUpdateFailed"),
                        "danger",
                    );
                }
                return;
            }

            if (target.classList.contains("gf-edit-status")) {
                const url = target.dataset.url;
                const previous = target.dataset.current || "";
                const nextValue = target.value;

                if (!nextValue) {
                    gf.showToast(gf.t("orderStatusRequired"), "danger");
                    target.value = previous;
                    return;
                }
                if (!url || nextValue === previous) {
                    return;
                }

                target.disabled = true;
                target.classList.add("gf-saving");

                try {
                    const data = await postOrderUpdate(url, nextValue);
                    target.dataset.current = nextValue;
                    gf.showToast(gf.t("orderStatusUpdated"), "success");

                    reloadBucket(bucket);

                    const numericStatus = parseInt(nextValue, 10);
                    const movedToCompleted =
                        numericStatus >= 50 ||
                        (Array.isArray(data.updatedOrders) &&
                            data.updatedOrders.some(
                                (order) => Number(order.status) >= 50,
                            ));
                    if (movedToCompleted && bucket !== "completed") {
                        reloadBucket("completed");
                    }
                } catch (err) {
                    target.value = previous;
                    target.disabled = false;
                    target.classList.remove("gf-saving");
                    gf.showToast(
                        err.message || gf.t("orderUpdateFailed"),
                        "danger",
                    );
                }
            }
        });

        tableEl.addEventListener("click", (event) => {
            const target = event.target;
            if (!(target instanceof Element)) {
                return;
            }

            const paidSaveBtn = target.closest(".gf-paid-save");
            if (paidSaveBtn) {
                const cell = paidSaveBtn.closest(".gf-paid-cell");
                if (cell) {
                    savePaidEditor(cell, dt);
                }
                return;
            }

            const paidCancelBtn = target.closest(".gf-paid-cancel");
            if (paidCancelBtn) {
                const cell = paidCancelBtn.closest(".gf-paid-cell");
                if (cell) {
                    cancelPaidEditor(cell);
                }
                return;
            }

            const paidTrigger = target.closest(
                ".gf-edit-paid-btn, .gf-paid-display",
            );
            if (paidTrigger) {
                const cell = paidTrigger.closest(".gf-paid-cell");
                if (cell) {
                    openPaidEditor(cell);
                }
                return;
            }

            const etaSaveBtn = target.closest(".gf-eta-save");
            if (etaSaveBtn) {
                const cell = etaSaveBtn.closest(".gf-eta-cell");
                if (cell) {
                    saveEtaEditor(cell, dt);
                }
                return;
            }

            const etaCancelBtn = target.closest(".gf-eta-cancel");
            if (etaCancelBtn) {
                const cell = etaCancelBtn.closest(".gf-eta-cell");
                if (cell) {
                    cancelEtaEditor(cell);
                }
                return;
            }

            const etaTrigger = target.closest(
                ".gf-edit-eta-btn, .gf-eta-display",
            );
            if (etaTrigger) {
                const cell = etaTrigger.closest(".gf-eta-cell");
                if (cell) {
                    openEtaEditor(cell);
                }
            }
        });

        tableEl.addEventListener("keydown", (event) => {
            const target = event.target;
            if (!(target instanceof HTMLInputElement)) {
                return;
            }

            if (target.classList.contains("gf-paid-input")) {
                const cell = target.closest(".gf-paid-cell");
                if (!cell) {
                    return;
                }
                if (event.key === "Enter") {
                    event.preventDefault();
                    savePaidEditor(cell, dt);
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    cancelPaidEditor(cell);
                }
                return;
            }

            if (target.classList.contains("gf-eta-input")) {
                const cell = target.closest(".gf-eta-cell");
                if (!cell) {
                    return;
                }
                if (event.key === "Enter") {
                    event.preventDefault();
                    saveEtaEditor(cell, dt);
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    cancelEtaEditor(cell);
                }
            }
        });
    }

    function initOrdersTables() {
        const gf = getHelper();
        if (!gf) {
            return;
        }

        const meta = readOrdersMeta();
        const tables = document.querySelectorAll("table[data-gf-orders-table]");

        tables.forEach((tableEl) => {
            const ajaxUrl = tableEl.dataset.ajaxUrl;
            const scope = tableEl.dataset.scope || "";
            const bucket = tableEl.dataset.bucket || "";
            if (!ajaxUrl || !scope || !bucket) {
                return;
            }

            const editable = tableEl.dataset.editable === "true";
            const showCharacter = tableEl.dataset.showCharacter === "true";
            const showEstimatedDelivery =
                tableEl.dataset.showEstimatedDelivery === "true";
            const showNotes = tableEl.dataset.showNotes === "true";

            const filterSelect = tableEl.id
                ? document.querySelector(
                      `select[data-gf-status-filter="${CSS.escape(tableEl.id)}"]`,
                  )
                : null;

            const columns = buildColumns(
                {
                    showCharacter,
                    showEstimatedDelivery,
                    showNotes,
                    editable,
                },
                meta,
            );

            const dt = new DataTable(
                tableEl,
                gf.getDataTablesDefaults({
                    serverSide: true,
                    processing: true,
                    order: [[0, "desc"]],
                    columns,
                    ajax: {
                        url: ajaxUrl,
                        data: (d) => {
                            d.scope = scope;
                            d.bucket = bucket;
                            if (filterSelect && filterSelect.value) {
                                d.status_filter = filterSelect.value;
                            }
                        },
                    },
                }),
            );

            registerTable(bucket, dt);

            if (filterSelect) {
                filterSelect.addEventListener("change", () => {
                    dt.ajax.reload();
                });
            }

            if (editable) {
                bindEditableHandlers(tableEl, dt, bucket);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initOrdersTables);
    } else {
        initOrdersTables();
    }
})();
