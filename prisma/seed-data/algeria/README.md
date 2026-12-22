# Algeria administrative-area import

The JSON file is intentionally empty until a current, authoritative Algerian government source and its terms are verified. Do not add guessed codes or treat a partial list as complete.

When a verified dataset is available, populate `wilayas-communes.json` with Arabic/French names and stable source-code strings. Record the source name and URL, publication date, license/terms, source revision, and SHA-256 checksum of the source artifact. The seed validates duplicate codes/names and commune parent references, upserts by source code in a transaction, and never deletes unknown rows. Compare source changes for human review before importing.

Branch records are created independently of this import and remain without wilaya/commune links until verified codes are loaded and explicitly assigned.
