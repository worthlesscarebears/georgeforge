(function () {
    "use strict";

    function initStoreTable() {
        const tableEl = document.getElementById("table-store");
        if (!tableEl) {
            return;
        }

        const table = new DataTable(
            tableEl,
            window.georgeforge.getDataTablesDefaults({
                order: [[0, "asc"]],
                columnDefs: [
                    { visible: false, targets: [0, 1] },
                    { orderable: false, targets: [6] },
                    { type: "num", targets: [4, 5] },
                    { responsivePriority: 1, targets: [2, 6] },
                ],
                drawCallback: function () {
                    const api = this.api();
                    const tbody = api.table().body();
                    if (!tbody) {
                        return;
                    }

                    tbody
                        .querySelectorAll("tr.group-row")
                        .forEach((row) => row.remove());

                    const currentOrder = api.order();
                    if (
                        !currentOrder ||
                        currentOrder.length === 0 ||
                        Number(currentOrder[0][0]) !== 0
                    ) {
                        return;
                    }

                    const colspan = api.columns(":visible").count() || 5;
                    let lastGroup = null;

                    api.rows({ page: "current" }).every(function () {
                        const node = this.node();
                        if (!node || !node.parentNode) {
                            return;
                        }

                        const group = node.dataset.group || "";
                        if (lastGroup !== group) {
                            const groupTr = document.createElement("tr");
                            groupTr.className = "group-row";

                            const groupTh = document.createElement("th");
                            groupTh.colSpan = colspan;
                            groupTh.className = "bg-primary text-white";
                            groupTh.textContent = group;

                            groupTr.appendChild(groupTh);
                            node.parentNode.insertBefore(groupTr, node);
                            lastGroup = group;
                        }
                    });
                },
            }),
        );

        table.on("responsive-resize", function () {
            const tbody = table.table().body();
            if (!tbody) {
                return;
            }
            const colspan = table.columns(":visible").count() || 5;
            tbody.querySelectorAll("tr.group-row th").forEach((th) => {
                th.colSpan = colspan;
            });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initStoreTable);
    } else {
        initStoreTable();
    }
})();
