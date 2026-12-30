


import { useEffect, useRef, useState } from "react";
import "./TestCaseAgent.css";
import * as XLSX from "xlsx";
import TestRailPage from "./TestRailPage";

interface ExecutionStep {
  step?: number | string;
  action?: string;
  test_action?: string;
  expected_result?: string;
}

interface TestCase {
  test_case_id?: string;
  title: string;
  requirement_name?: string;
  requirement_id?: string;
  user_story_id?: string;
  scenario_id?: string;
  acceptance_criteria_id?: string | string[];
  test_case_type?: string;
  priority?: string;
  severity?: string;
  test_level?: string;
  test_environment?: string;
  preconditions?: string[] | string;
  test_data?: string | object;
  execution_steps?: (ExecutionStep | string)[];
  expected_result?: string;
  ai_predicted_result?: string;
  execution_status?: string;
  defect_id?: string;
  evidence?: string;
  automation_status?: string;
  executed_by?: string;
  execution_date?: string;
  reviewed_by?: string;
  review_status?: "Pending" | "Approved" | "Rejected";
  review_comment?: string;
  reviewed_at?: string;
}

type InputMode = "manual" | "file" | null;

const API_URL = '/api/testcase';

function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<InputMode>(null);
  const [scenarioId, setScenarioId] = useState("");
  const [scenario, setScenario] = useState("");
  const [requirementId, setRequirementId] = useState("");
  const [requirementName, setRequirementName] = useState("");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [priority, setPriority] = useState("Medium");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [previousTestCases, setPreviousTestCases] = useState<TestCase[]>([]);

  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  const [searchTerm] = useState("");
  const [typeFilter] = useState("");
  const [priorityFilter] = useState("");

  const [expandedCases, setExpandedCases] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showTestRail, setShowTestRail] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<TestCase | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"Approved" | "Rejected">("Approved");
  const [reviewerName, setReviewerName] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);

  const openTestRail = async () => {
    const newTab = window.open("about:blank", "_blank");
    if (!newTab) {
      setError("Please allow pop-ups to open TestRail.");
      return;
    }
    try {
      const response = await fetch(`${API_URL}/testrail/status`);
      const status = await response.json();
      if (!response.ok || !status.configured || !status.base_url) {
        newTab.close();
        setError(status.message || "TestRail is not configured yet.");
        return;
      }
      newTab.location.href = status.base_url;
    } catch {
      newTab.close();
      setError("Could not open TestRail. Check the TestRail connection.");
    }
  };



  // Load previously saved test cases from the backend.
  const loadPreviousTestCases = async () => {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(`${API_URL}/test-cases`);

      if (!response.ok) {
        throw new Error("Could not load saved test cases.");
      }

      const data = await response.json();

      const savedCases = Array.isArray(data)
        ? data
        : data.test_cases ?? data.data ?? [];

      setPreviousTestCases(savedCases);
    } catch (err) {
      setHistoryError(
        err instanceof Error
          ? err.message
          : "Unable to load previous test cases."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadPreviousTestCases();
  }, []);

  const handleFile = (file?: File) => {
    if (!file) return;

    setSelectedFile(file);
    setError("");
  };

  const removeFile = () => {
    setSelectedFile(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const selectMode = (mode: InputMode) => {
    setInputMode(mode);
    setError("");

    if (mode === "manual") {
      removeFile();
    } else {
      setScenario("");
      setAcceptanceCriteria("");
    }
  };

  const generateTestCases = async () => {
    if (!inputMode) {
      setError("Please choose Manual Entry or Upload a File.");
      return;
    }

    if (inputMode === "manual" && !scenario.trim()) {
      setError("Please enter your requirement details.");
      return;
    }

    if (inputMode === "file" && !selectedFile) {
      setError("Please upload a requirement document.");
      return;
    }

    setLoading(true);
    setError("");
    setTestCases([]);
    setExpandedCases([]);

    try {
      let response: Response;

      const criteria = acceptanceCriteria
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean);

      if (inputMode === "file" && selectedFile) {
        const formData = new FormData();

        formData.append("file", selectedFile);
        formData.append("scenario_id", scenarioId);
        formData.append("requirement_id", requirementId);
        formData.append(
          "acceptance_criteria_id",
          JSON.stringify(criteria)
        );
        formData.append("priority", priority);
        formData.append("requirement_name", requirementName.trim());

        response = await fetch(
          `${API_URL}/generate-test-cases-from-file`,
          {
            method: "POST",
            body: formData,
          }
        );
      } else {
        const payload = {
          scenario_id: scenarioId || null,
          scenario,
          requirement_id: requirementId || null,
          acceptance_criteria_id: criteria,
          priority,
        };

        const query = new URLSearchParams({ requirement_name: requirementName.trim() });

        response = await fetch(`${API_URL}/generate-test-cases?${query}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);

        throw new Error(
          errorData?.detail || `Server error: ${response.status}`
        );
      }

      const data = await response.json();

      const generatedCases = Array.isArray(data)
        ? data
        : data.test_cases ?? data.generated_test_cases ?? data.data ?? [];

      if (!Array.isArray(generatedCases)) {
        throw new Error("Invalid response received from backend.");
      }

      setTestCases(generatedCases);

      if (generatedCases.length === 0) {
        setError("No test cases were generated.");
      } else {
        setExpandedCases(
          generatedCases.map(
            (item: TestCase, index: number) =>
              item.test_case_id || `TC-${index + 1}`
          )
        );

        // Refresh the saved history after successful generation.
        await loadPreviousTestCases();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleCase = (id: string) => {
    setExpandedCases((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id]
    );
  };

  const renderValue = (value: unknown) => {
    if (value === null || value === undefined || value === "") {
      return <span className="muted">Not available</span>;
    }

    if (Array.isArray(value)) {
      return (
        <ul className="value-list">
          {value.map((item, index) => (
            <li key={index}>{String(item)}</li>
          ))}
        </ul>
      );
    }

    if (typeof value === "object") {
      return (
        <span style={{ whiteSpace: "pre-wrap" }}>
          {Object.entries(value as Record<string, unknown>)
            .map(([key, val]) => `${key}: ${String(val)}`)
            .join("\n")}
        </span>
      );
    }

    return String(value);
  };

  const renderSteps = (steps?: (ExecutionStep | string)[]) => {
    if (!steps || steps.length === 0) {
      return <span className="muted">No execution steps available.</span>;
    }

    return (
      <div className="step-table-wrapper">
        <table className="step-table">
          <thead>
            <tr>
              <th>Step</th>
              <th>Test Action</th>
              <th>Expected Result</th>
            </tr>
          </thead>

          <tbody>
            {steps.map((step, index) => {
              const isString = typeof step === "string";
              const item = isString ? null : step;

              return (
                <tr key={index}>
                  <td>{item?.step ?? index + 1}</td>
                  <td>
                    {isString
                      ? step
                      : item?.action ?? item?.test_action ?? "Not available"}
                  </td>
                  <td>
                    {isString
                      ? "Not specified"
                      : item?.expected_result ?? "Not available"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderField = (label: string, value: unknown) => (
    <div className="output-row">
      <strong>{label}</strong>
      <span
        style={{
          whiteSpace: label === "Test Data" ? "pre-wrap" : "normal",
        }}
      >
        {renderValue(value)}
      </span>
    </div>
  );

  // Download generated or saved test cases.
  const downloadFile = (
    cases: TestCase[],
    format: "json" | "csv" | "xlsx",
    filename: string
  ) => {
    if (cases.length === 0) return;

    // Excel download
    if (format === "xlsx") {
      const worksheetData = cases.map((item) => ({
        "Test Case ID": item.test_case_id || "",
        "Title": item.title || "",
        "Requirement Name": item.requirement_name || "",
        "Requirement ID": item.requirement_id || item.user_story_id || "",
        "Scenario ID": item.scenario_id || "",
        "Acceptance Criteria ID": Array.isArray(item.acceptance_criteria_id)
          ? item.acceptance_criteria_id.join(", ")
          : item.acceptance_criteria_id || "",
        "Test Case Type": item.test_case_type || "",
        "Priority": item.priority || "",
        "Severity": item.severity || "",
        "Test Level": item.test_level || "",
        "Test Environment": item.test_environment || "",
        "Preconditions": Array.isArray(item.preconditions)
          ? item.preconditions.join(", ")
          : item.preconditions || "",
        "Test Data":
          typeof item.test_data === "object" && item.test_data !== null
            ? JSON.stringify(item.test_data)
            : item.test_data || "",
        "Execution Steps": JSON.stringify(item.execution_steps || []),
        "Expected Result": item.expected_result || "",
        "AI Predicted Result": item.ai_predicted_result || "",
        "Execution Status": item.execution_status || "",
        "Defect ID": item.defect_id || "",
        "Evidence": item.evidence || "",
        "Automation Status": item.automation_status || "",
        "Executed By": item.executed_by || "",
        "Execution Date": item.execution_date || "",
        "Reviewed By": item.reviewed_by || "",
      }));

      const worksheet = XLSX.utils.json_to_sheet(worksheetData);
      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(workbook, worksheet, "Test Cases");

      XLSX.writeFile(workbook, `${filename}.xlsx`);
      return;
    }

    let content = "";
    let mimeType = "";

    // JSON download
    if (format === "json") {
      content = JSON.stringify(cases, null, 2);
      mimeType = "application/json";
    } else {
      // CSV download
      const headers = [
        "Test Case ID",
        "Title",
        "Requirement Name",
        "Requirement ID",
        "Scenario ID",
        "Test Case Type",
        "Priority",
        "Severity",
        "Test Level",
        "Preconditions",
        "Test Data",
        "Execution Steps",
        "Expected Result",
        "AI Predicted Result",
        "Execution Status",
      ];

      const rows = cases.map((item) => [
        item.test_case_id,
        item.title,
        item.requirement_name,
        item.requirement_id || item.user_story_id,
        item.scenario_id,
        item.test_case_type,
        item.priority,
        item.severity,
        item.test_level,
        item.preconditions,
        item.test_data,
        item.execution_steps,
        item.expected_result,
        item.ai_predicted_result,
        item.execution_status,
      ]);

      const escapeCSV = (value: unknown) => {
        let text = "";

        if (value === null || value === undefined) {
          text = "";
        } else if (typeof value === "object") {
          text = JSON.stringify(value);
        } else {
          text = String(value);
        }

        return `"${text.replace(/"/g, '""')}"`;
      };

      content = [
        headers.map(escapeCSV).join(","),
        ...rows.map((row) => row.map(escapeCSV).join(",")),
      ].join("\n");

      mimeType = "text/csv;charset=utf-8;";
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `${filename}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  const filterCases = (cases: TestCase[]) => {
    return cases.filter((testCase) => {
      const search = searchTerm.toLowerCase().trim();

      const matchesSearch =
        (testCase.test_case_id || "").toLowerCase().includes(search) ||
        (testCase.title || "").toLowerCase().includes(search);

      const matchesType =
        !typeFilter || typeFilter === "All" ||
        testCase.test_case_type === typeFilter;

      const matchesPriority =
        !priorityFilter || priorityFilter === "All" ||
        testCase.priority === priorityFilter;

      return matchesSearch && matchesType && matchesPriority;
    });
  };

  const filteredTestCases = filterCases(testCases);
  const filteredHistory = filterCases(previousTestCases);

  // History grouped under each requirement name.
  const historyGroups = filteredHistory.reduce((groups, item) => {
    const name = item.requirement_name || "Older test cases (no requirement name)";
    groups.set(name, [...(groups.get(name) ?? []), item]);
    return groups;
  }, new Map<string, TestCase[]>());

  const openReviewPanel = (testCase: TestCase, decision: "Approved" | "Rejected") => {
    setReviewTarget(testCase);
    setReviewDecision(decision);
    setReviewerName(testCase.reviewed_by || "");
    setReviewComment(testCase.review_comment || "");
  };

  const reviewTestCase = async () => {
    if (!reviewTarget?.test_case_id) {
      setError("This test case has no ID and cannot be reviewed.");
      return;
    }
    if (!reviewerName.trim()) {
      setError("Please enter the test lead / reviewer name.");
      return;
    }
    if (reviewDecision === "Rejected" && !reviewComment.trim()) {
      setError("Please provide a rejection reason.");
      return;
    }
    setReviewSaving(true);
    setError("");
    try {
      const response = await fetch(
        `${API_URL}/test-cases/${encodeURIComponent(reviewTarget.test_case_id)}/review`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: reviewDecision, reviewed_by: reviewerName.trim(), comment: reviewComment.trim() }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Could not save the review decision.");
      const update = (items: TestCase[]) => items.map(item =>
        item.test_case_id === reviewTarget.test_case_id ? { ...item, ...data } : item
      );
      setTestCases(update);
      setPreviousTestCases(update);
      setReviewTarget(null);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Review action failed.");
    } finally {
      setReviewSaving(false);
    }
  };

  const allReviewCases = [...testCases, ...previousTestCases].reduce((acc, item) => {
    const key = item.test_case_id || item.title;
    if (!acc.some(existing => (existing.test_case_id || existing.title) === key)) acc.push(item);
    return acc;
  }, [] as TestCase[]);
  const acceptedCases = allReviewCases.filter(item => item.review_status === "Approved");
  const rejectedCases = allReviewCases.filter(item => item.review_status === "Rejected");

  const renderTestCase = (testCase: TestCase, index: number) => {
    const id = testCase.test_case_id || `TC-${index + 1}`;
    const expanded = expandedCases.includes(id);

    return (
      <article className="test-card" key={`${id}-${index}`}>
        <div
          className="test-card-header"
          onClick={() => toggleCase(id)}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggleCase(id);
            }
          }}
          style={{ cursor: "pointer" }}
        >
          <div>
            <span className="test-id">{id}</span>
            <h3>{testCase.title}</h3>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="priority-badge">
              {testCase.priority || "Medium"}
            </span>
            <span aria-label={expanded ? "Collapse" : "Expand"}>
              {expanded ? "−" : "+"}
            </span>
          </div>
        </div>

        {expanded && (
          <div>
            <h4 className="output-heading">Test Case Information</h4>

            <div className="output-table">
              {renderField("Test Case ID", testCase.test_case_id)}
              {renderField("Test Case Title", testCase.title)}
              {renderField(
                "Requirement / User Story ID",
                testCase.requirement_id || testCase.user_story_id
              )}
              {renderField("Test Scenario ID", testCase.scenario_id)}
              {renderField(
                "Acceptance Criteria ID",
                testCase.acceptance_criteria_id
              )}
              {renderField("Test Case Type", testCase.test_case_type)}
              {renderField("Priority", testCase.priority)}
              {renderField("Severity", testCase.severity)}
              {renderField("Test Level", testCase.test_level)}
              {renderField("Test Environment", testCase.test_environment)}
              {renderField("Preconditions", testCase.preconditions)}
              {renderField(
                "Test Data",
                typeof testCase.test_data === "string"
                  ? testCase.test_data
                  : testCase.test_data && typeof testCase.test_data === "object"
                    ? Object.entries(testCase.test_data)
                        .map(([key, value]) => `${key}: ${String(value)}`)
                        .join("\n")
                    : "Not available"
              )}
              {renderField("Expected Result", testCase.expected_result)}
            </div>

            <h4 className="output-heading">Execution Steps</h4>
            {renderSteps(testCase.execution_steps)}

            <h4 className="output-heading">Test Lead Review</h4>
            <div className="review-panel">
              <div className="review-status-row">
                <strong>Review status</strong>
                <span className={`review-status ${String(testCase.review_status || "Pending").toLowerCase()}`}>
                  {testCase.review_status || "Pending"}
                </span>
              </div>
              {renderField("Reviewed By", testCase.reviewed_by)}
              {renderField("Review Comment", testCase.review_comment)}
              <div className="review-actions">
                <button type="button" className="review-approve-btn"
                  onClick={() => openReviewPanel(testCase, "Approved")}
                  disabled={testCase.review_status === "Approved"}>✓ Approve</button>
                <button type="button" className="review-reject-btn"
                  onClick={() => openReviewPanel(testCase, "Rejected")}
                  disabled={testCase.review_status === "Rejected"}>✕ Reject</button>
              </div>
              <p className="review-hint">Only the test lead should record the final review decision.</p>
            </div>

            <h4 className="output-heading">Execution & Review Details</h4>

            <div className="output-table">
              {renderField(
                "AI Predicted Result",
                testCase.ai_predicted_result
              )}

              {renderField("Defect ID", testCase.defect_id)}
              {renderField("Evidence", testCase.evidence)}
              {renderField(
                "Automation Status",
                testCase.automation_status
              )}
              {renderField("Executed By", testCase.executed_by)}
              {renderField("Execution Date", testCase.execution_date)}
              {renderField("Reviewed By", testCase.reviewed_by)}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="testcase-agent app">
      <header className="header">
        <div className="brand">
          <img
            src="/logo.jpg"
            alt="Testcase Agent"
            className="brand-mark"
          />
          <div>
            <h1>Testcase Agent</h1>
            <span>INTELLIGENT TEST GENERATION</span>
          </div>
        </div>

        <div className="testcase-header-actions">
          <button type="button" className="testrail-open-button" onClick={openTestRail}>
            Open in TestRail ↗
          </button>
          <button
            type="button"
            className="testrail-toggle"
            onClick={() => setShowTestRail((current) => !current)}
            aria-pressed={showTestRail}
          >
            {showTestRail ? "← Back to Test Cases" : "TestRail Workspace"}
          </button>
          <div className="header-status">
            <span className="status-dot"></span>
            AI POWERED
          </div>
        </div>
      </header>

      <main className="container">
        {showTestRail ? (
          <section className="testrail-embedded-view">
            <TestRailPage />
          </section>
        ) : (
          <>
        <section className="intro">
          <div className="eyebrow">
            QUALITY ASSURANCE / TEST CASE DESIGN
          </div>

          <h2>
            Turn requirements into
            <br />
            <span>smarter test cases.</span>
          </h2>

          <p>
            Generate structured, detailed test cases following
            the Template B QA standard.
          </p>
        </section>

        <section className="form-card">
          <div className="section-heading">
            <div>
              <span className="section-number">01 / INPUT</span>
              <h3>Requirement details</h3>
              <p>Choose how you want to provide your requirements.</p>
            </div>

            <span className="required-note">
              * Required: Scenario description or document
            </span>
          </div>

          <div className="mode-grid">
            <button
              type="button"
              className={`mode-card ${inputMode === "manual" ? "active" : ""}`}
              onClick={() => selectMode("manual")}
            >
              <span className="mode-icon">✎</span>
              <strong>Enter Manually</strong>
              <span>Type your requirement and acceptance criteria.</span>
              <small>MANUAL INPUT →</small>
            </button>

            <button
              type="button"
              className={`mode-card ${inputMode === "file" ? "active" : ""}`}
              onClick={() => selectMode("file")}
            >
              <span className="mode-icon">↥</span>
              <strong>Upload a File</strong>
              <span>Upload your requirement document.</span>
              <small>DOCUMENT UPLOAD →</small>
            </button>
          </div>

          <div className="form-group">
            <label htmlFor="requirementName">
              Requirement Name <span className="optional-label">OPTIONAL</span>
            </label>
            <input
              id="requirementName"
              type="text"
              placeholder="e.g. Food Delivery App - Login Page"
              value={requirementName}
              onChange={(e) => setRequirementName(e.target.value)}
            />
            <span className="field-hint">
              Test cases are saved under this name. If left empty, the file name or first line is used.
            </span>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="scenarioId">
                Test Scenario ID <span className="optional-label">OPTIONAL</span>
              </label>
              <input
                id="scenarioId"
                type="text"
                placeholder="e.g. TS-LOGIN-001"
                value={scenarioId}
                onChange={(e) => setScenarioId(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="requirementId">
                Requirement / User Story ID{" "}
                <span className="optional-label">OPTIONAL</span>
              </label>
              <input
                id="requirementId"
                type="text"
                placeholder="e.g. REQ-LOGIN"
                value={requirementId}
                onChange={(e) => setRequirementId(e.target.value)}
              />
            </div>
          </div>

          {inputMode === "manual" && (
            <>
              <div className="form-group">
                <label htmlFor="scenario">Requirement / Scenario *</label>
                <textarea
                  id="scenario"
                  placeholder="Describe the feature, user journey and expected behaviour..."
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                  rows={5}
                />
                <span className="field-hint">
                  Provide sufficient details to generate accurate test cases.
                </span>
              </div>

              <div className="form-group">
                <label htmlFor="acceptanceCriteria">
                  Acceptance Criteria IDs{" "}
                  <span className="optional-label">OPTIONAL</span>
                </label>
                <textarea
                  id="acceptanceCriteria"
                  placeholder={"Enter one ID per line\nAC-01\nAC-02\nAC-03"}
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  rows={3}
                />
              </div>
            </>
          )}

          {inputMode === "file" && (
            <>
              <div className="upload-divider">
                <span>UPLOAD REQUIREMENT DOCUMENT</span>
              </div>

              <div
                className={`upload-area ${isDragging ? "dragging" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFile(e.dataTransfer.files[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />

                {selectedFile ? (
                  <div className="selected-file">
                    <div className="file-icon">FILE</div>
                    <div className="file-information">
                      <strong>{selectedFile.name}</strong>
                      <span>
                        {(selectedFile.size / 1024).toFixed(1)} KB · Ready to upload
                      </span>
                    </div>
                    <button
                      type="button"
                      className="remove-file"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile();
                      }}
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="upload-icon">↥</div>
                    <strong>Drop your file here or browse</strong>
                    <p>Choose a requirement document from your computer.</p>
                    <span className="browse-label">BROWSE FILES</span>
                  </>
                )}
              </div>
            </>
          )}

          <div className="form-group">
            <label htmlFor="priority">Generation Priority</label>
            <select
              id="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>

          {error && <div className="error">{error}</div>}

          <button
            className="generate-btn"
            onClick={generateTestCases}
            disabled={loading}
          >
            {loading ? (
              <>
                <span className="button-spinner"></span>
                Generating test cases...
              </>
            ) : (
              <>
                <span>✦</span>
                Generate detailed test cases
                <span className="button-arrow">→</span>
              </>
            )}
          </button>

          <p className="privacy-note">
            Generated output follows Template B – Detailed Test Case Design.
          </p>
        </section>

        {loading && (
          <div className="loading">
            <div className="spinner"></div>
            <h3>Creating your test cases</h3>
            <p>Your AI agent is analysing the requirements...</p>
          </div>
        )}

        {testCases.length > 0 && (
          <section className="results">
            <div className="results-header">
              <div>
                <span className="section-number">02 / OUTPUT</span>
                <h2>Template B – Detailed Test Case Design</h2>
                <p>{testCases.length} detailed test cases generated.</p>
              </div>

              <button
                className="clear-btn"
                onClick={() => setTestCases([])}
              >
                Clear results
              </button>
            </div>

            <div className="download-actions">
              <button
                className="clear-btn"
                onClick={() =>
                  downloadFile(testCases, "csv", "generated-test-cases")
                }
              >
                Download CSV
              </button>

              <button
                className="clear-btn"
                onClick={() =>
                  downloadFile(testCases, "xlsx", "generated-test-cases")
                }
              >
                Download Excel
              </button>

              <button
                className="clear-btn"
                onClick={() =>
                  downloadFile(testCases, "json", "generated-test-cases")
                }
              >
                Download JSON
              </button>
            </div>

            {filteredTestCases.map(renderTestCase)}
          </section>
        )}

        <section className="results">
          <div className="results-header">
            <div>
              <span className="section-number">03 / ACCEPTED</span>
              <h2>Accepted Test Cases</h2>
              <p>{acceptedCases.length} approved test cases ready to download.</p>
            </div>
            <button className="clear-btn" disabled={!acceptedCases.length}
              onClick={() => downloadFile(acceptedCases, "xlsx", "accepted-test-cases")}>
              Download Accepted (Excel)
            </button>
          </div>
          {acceptedCases.length ? acceptedCases.map(renderTestCase) :
            <p className="mode-hint">Approved test cases will appear here.</p>}
        </section>

        <section className="results">
          <div className="results-header">
            <div>
              <span className="section-number">04 / REVIEW</span>
              <h2>Rejected Test Cases – Review</h2>
              <p>{rejectedCases.length} rejected test cases requiring review.</p>
            </div>
          </div>
          {rejectedCases.length ? rejectedCases.map(renderTestCase) :
            <p className="mode-hint">Rejected test cases and their feedback will remain here.</p>}
        </section>

        <section className="results">
          <div className="results-header">
            <div>
              <span className="section-number">05 / HISTORY</span>
              <h2>Previously Generated Test Cases</h2>
              <p>Access your previously saved test cases.</p>
            </div>

            <button
              className="clear-btn"
              onClick={() => setShowHistory((previous) => !previous)}
            >
              {showHistory ? "Hide history" : "View history"}
            </button>
          </div>

          {showHistory && (
            <>
              <button
                className="clear-btn"
                onClick={loadPreviousTestCases}
                disabled={historyLoading}
              >
                {historyLoading ? "Refreshing..." : "Refresh history"}
              </button>

              {historyError && <div className="error">{historyError}</div>}

              {historyLoading ? (
                <p className="mode-hint">Loading saved test cases...</p>
              ) : previousTestCases.length === 0 ? (
                <p className="mode-hint">
                  No previously saved test cases were found.
                </p>
              ) : (
                <>
                  <p className="mode-hint">
                    {previousTestCases.length} saved test cases.
                  </p>

                  <div className="download-actions">
                    <button
                      className="clear-btn"
                      onClick={() =>
                        downloadFile(
                          previousTestCases,
                          "csv",
                          "saved-test-cases"
                        )
                      }
                    >
                      Download history CSV
                    </button>

                    <button
                      className="clear-btn"
                      onClick={() =>
                        downloadFile(
                          previousTestCases,
                          "xlsx",
                          "saved-test-cases"
                        )
                      }
                    >
                      Download history Excel
                    </button>

                    <button
                      className="clear-btn"
                      onClick={() =>
                        downloadFile(
                          previousTestCases,
                          "json",
                          "saved-test-cases"
                        )
                      }
                    >
                      Download history JSON
                    </button>
                  </div>

                  {Array.from(historyGroups, ([name, cases]) => (
                    <div key={name}>
                      <h3 className="output-heading">{name} ({cases.length})</h3>
                      {cases.map(renderTestCase)}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </section>
          </>
        )}
      </main>

      {reviewTarget && (
        <aside className="review-side-panel" aria-label="Test case feedback">
          <div className="review-side-header">
            <div>
              <span className="section-number">TEST CASE FEEDBACK</span>
              <h2>{reviewDecision === "Approved" ? "Accept test case" : "Reject test case"}</h2>
              <p>{reviewTarget.test_case_id} · {reviewTarget.title}</p>
            </div>
            <button type="button" className="review-side-close" onClick={() => setReviewTarget(null)}>×</button>
          </div>
          <label>Reviewer name
            <input value={reviewerName} onChange={e => setReviewerName(e.target.value)} placeholder="Enter test lead name" />
          </label>
          <label>{reviewDecision === "Rejected" ? "Rejection reason *" : "Feedback / comment"}
            <textarea value={reviewComment} onChange={e => setReviewComment(e.target.value)}
              rows={5} placeholder={reviewDecision === "Rejected" ? "Explain why this test case is rejected..." : "Add optional feedback..."} />
          </label>
          <div className="review-side-actions">
            <button type="button" className="clear-btn" onClick={() => setReviewTarget(null)}>Cancel</button>
            <button type="button" className="generate-btn" disabled={reviewSaving}
              onClick={reviewTestCase}>{reviewSaving ? "Saving..." : `Confirm ${reviewDecision}`}</button>
          </div>
        </aside>
      )}

      <footer>
        <span>TESTCASE AGENT</span>
        <span>INTELLIGENT QUALITY ASSURANCE</span>
      </footer>
    </div>
  );
}

export default App;
