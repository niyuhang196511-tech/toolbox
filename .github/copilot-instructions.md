# Copilot Instructions

## Repository Overview

This is a **data-only repository** — it contains no source code, build system, or tests. It collects Chinese provincial medical insurance consumable fee schedules (各省可单独收费耗材目录) as reference documents.

## Structure

All documents live under `各省可单独收费耗材目录/`, organized by province (e.g., `北京/`, `浙江/`, `山东/`). Each province folder contains one or more official policy documents.

## File Formats

Documents come in mixed formats depending on how each province publishes them: PDF, XLSX, XLS, DOCX, and occasionally compressed archives (ZIP, RAR). There is no single canonical format.

## Conventions

- **Folder names** are Chinese province/municipality names.
- **File names** preserve the original document titles from the issuing authority — do not rename them.
- When adding a new province or updating an existing one, place the file directly in the corresponding province folder.

## Working with This Repository

- When asked to extract or analyze data, prefer reading XLSX/XLS files programmatically (e.g., with Python `openpyxl` or `pandas`). PDFs may require OCR or `pdfplumber`.
- Document contents are in **Chinese**. Respond in the same language the user uses.
