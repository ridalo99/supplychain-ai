# Product gallery

[Back to README](../README.md) · [Watch the 27-second walkthrough (MP4)](assets/current-demo/portfolio-walkthrough.mp4?raw=true) · [Reproduce](demo-guide.md)

These are actual browser captures from [CI run 53243607822](https://github.com/ridalo99/supplychain-ai/actions/runs/53243607822), source commit `173179f107efda0772a871185ed6631e9ca3e62d`, 2027-01-02. All data are synthetic. The recorded assistant is in deterministic ERP-data mode, not live LLM inference. ERP receipts come from the local simulator. The MP4 is a silent compressed transcode of the captured WebM.

[Capture metadata](assets/current-demo/capture.json)

## Pos Validation

Synthetic point-of-sale data validation, duplicates and rejected rows.

![Synthetic point-of-sale data validation, duplicates and rejected rows.](assets/current-demo/00-pos-validation.png)

## Ingredient Planning

Café ingredient quantities calculated from synthetic sales and recipe data.

![Café ingredient quantities calculated from synthetic sales and recipe data.](assets/current-demo/00-ingredient-planning.png)

## Sales Import

Bundled synthetic industry sales data, imported as the planning user.

![Bundled synthetic industry sales data, imported as the planning user.](assets/current-demo/01-sales-import.png)

## Purchase Proposal

Actual backend-calculated purchase quantity and approval basis.

![Actual backend-calculated purchase quantity and approval basis.](assets/current-demo/02-purchase-proposal.png)

## Forecast

Forecast model comparison, holdout error and order calculation.

![Forecast model comparison, holdout error and order calculation.](assets/current-demo/03-forecast.png)

## Human Approval

Separate human approval gate under the purchasing role.

![Separate human approval gate under the purchasing role.](assets/current-demo/04-human-approval.png)

## Sandbox Receipt

Confirmed receipt from the local partner simulator, not production ERPNext.

![Confirmed receipt from the local partner simulator, not production ERPNext.](assets/current-demo/05-sandbox-receipt.png)

## Audit

Audit trail records approval and receipt.

![Audit trail records approval and receipt.](assets/current-demo/06-audit.png)

## Dashboard

Live synthetic purchasing and inventory dashboard.

![Live synthetic purchasing and inventory dashboard.](assets/current-demo/07-dashboard.png)

## Ai Assistant

Contextual assistant; answer mode is displayed by the application.

![Contextual assistant; answer mode is displayed by the application.](assets/current-demo/08-ai-assistant.png)

## Inventory

Real synthetic warehouse stock records.

![Real synthetic warehouse stock records.](assets/current-demo/09-inventory.png)

## Policy Sources

Role-filtered policy search, displaying the selected source and version.

![Role-filtered policy search, displaying the selected source and version.](assets/current-demo/10-policy-sources.png)

## Suppliers

Supplier management in the purchasing workspace.

![Supplier management in the purchasing workspace.](assets/current-demo/11-suppliers.png)

