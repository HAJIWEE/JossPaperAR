# FMEA / IEC 60812:2018 Threshold Table

RPN = Severity (S) × Occurrence (O) × Detectability (D), each rated 1–10.

| RPN band | Action | MUST DO / MUST NOT DO framing |
|----------|--------|------------------------------|
| RPN ≥ 200 | Mandatory mitigation — design change | MUST NOT DO justified (severity/catastrophic threshold)
| RPN 100–199 | Mitigation recommended — added safeguard or inspection | MUST DO with safeguard; MONITOR required |
| RPN < 100 | Monitor in operating phase | MUST DO suffices |

**Severity 9–10 (catastrophic / regulatory failure):** regardless of RPN, treat as MUST NOT DO candidate.

**When to apply FMEA:** at PAR, for each finding that could become a rule change. Score S × O × D, then consult the band above.

**Guidance:** even in RPN ≥ 200 band, prefer MUST DO framing first ("MUST ensure no secrets enter the diff"); fall back to MUST NOT DO only when the positive framing would be vague or unactionable.

**Important:** IEC 60812:2018 specifies no universal action threshold. The bands above are a starter calibration. Recalibrate at PAR if they prove too tight or too loose, and document your project's chosen threshold in this file.

**To customize:** Adjust RPN bands and severity cutoffs to match your project's risk tolerance. Document any changes here so the calibration is visible to all sessions.
