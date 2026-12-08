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

    function getHelper() {
        return window.georgeforge;
    }

    function renderPaidCell(row) {
        const gf = getHelper();
        const paidNum = parseFloat(row.paid);
        const depositNum = parseFloat(row.deposit);
        const discountNum = parseFloat(row.discount_amount || "0");
        const discountLabel = row.discount_label || "";

        let discountHtml = "";
        if (!Number.isNaN(discountNum) && discountNum > 0) {
            const labelPart = discountLabel
                ? ` (${gf.escapeHtml(discountLabel)})`
                : "";
            discountHtml =
                `<div class="small text-success">` +
                `${gf.escapeHtml(gf.gettext("Discount"))}: -${gf.escapeHtml(gf.formatISK(discountNum))}${labelPart}` +
                `</div>`;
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
                `${gf.escapeHtml(gf.gettext("Deposit due"))}: ${gf.escapeHtml(gf.formatISK(depositNum))}` +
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

    function renderStatusCell(row) {
        const gf = getHelper();
        const badgeClass =
            STATUS_BADGE_CLASSES[Number(row.status)] || "text-bg-secondary";
        return (
            `<span class="badge ${badgeClass}">` +
            `${gf.escapeHtml(row.status_display)}` +
            `</span>`
        );
    }

    function buildColumns(options) {
        const gf = getHelper();
        const { showCharacter, showEstimatedDelivery, showNotes } = options;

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
                        ? gf.escapeHtml(row.delivery_system_name)
                        : row.delivery_system_name,
            },
            {
                data: "paid",
                className: "text-end",
                render: (_data, type, row) =>
                    type === "display" ? renderPaidCell(row) : row.paid,
            },
            {
                data: "status",
                responsivePriority: 2,
                render: (_data, type, row) =>
                    type === "display"
                        ? renderStatusCell(row)
                        : row.status_display,
            },
        );

        if (showEstimatedDelivery) {
            columns.push({
                data: "estimated_delivery_date",
                render: (_data, type, row) =>
                    type === "display"
                        ? gf.escapeHtml(row.estimated_delivery_date || "")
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

    function initOrdersTables() {
        const gf = getHelper();
        if (!gf) {
            return;
        }

        const tables = document.querySelectorAll("table[data-gf-orders-table]");

        tables.forEach((tableEl) => {
            const ajaxUrl = tableEl.dataset.ajaxUrl;
            const scope = tableEl.dataset.scope || "";
            const bucket = tableEl.dataset.bucket || "";
            if (!ajaxUrl || !scope || !bucket) {
                return;
            }

            const showCharacter = tableEl.dataset.showCharacter === "true";
            const showEstimatedDelivery =
                tableEl.dataset.showEstimatedDelivery === "true";
            const showNotes = tableEl.dataset.showNotes === "true";

            const filterSelect = tableEl.id
                ? document.querySelector(
                      `select[data-gf-status-filter="${CSS.escape(tableEl.id)}"]`,
                  )
                : null;

            const columns = buildColumns({
                showCharacter,
                showEstimatedDelivery,
                showNotes,
            });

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
                            const extra = {
                                scope,
                                bucket,
                            };
                            if (filterSelect && filterSelect.value) {
                                extra.status_filter = filterSelect.value;
                            }
                            return gf.compactDataTablesParams(d, extra);
                        },
                    },
                }),
            );

            if (filterSelect) {
                filterSelect.addEventListener("change", () => {
                    dt.ajax.reload();
                });
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initOrdersTables);
    } else {
        initOrdersTables();
    }
})();
