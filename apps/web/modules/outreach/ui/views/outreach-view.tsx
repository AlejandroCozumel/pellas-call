"use client";

import { api } from "@workspace/backend/_generated/api";
import type { Id } from "@workspace/backend/_generated/dataModel";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Dropzone,
  DropzoneContent,
  DropzoneEmptyState,
} from "@workspace/ui/components/dropzone";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  CalendarClockIcon,
  CheckCircle2Icon,
  DownloadIcon,
  FileSpreadsheetIcon,
  LockIcon,
  PhoneCallIcon,
  PlugIcon,
  PlayIcon,
  SaveIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

type MaintenanceCsvRow = {
  customerId: string;
  customerName: string;
  phone: string;
  email?: string;
  vehicle: string;
  plate?: string;
  maintenanceDueDate: string;
  maintenanceReason: string;
  preferredWorkshop?: string;
  notes?: string;
};

type ParsedCsv = {
  rows: MaintenanceCsvRow[];
  rowCount: number;
};

type WorkflowStatus = "draft" | "enabled" | "paused" | "disabled";
type VapiAssistants = typeof api.private.vapi.getAssistants._returnType;
type VapiPhoneNumbers = typeof api.private.vapi.getPhoneNumbers._returnType;
type VapiBackendConfigStatus =
  typeof api.private.vapi.getBackendConfigStatus._returnType;

const columnAliases: Record<keyof MaintenanceCsvRow, string[]> = {
  customerId: ["customer_id", "customerid", "external_customer_id"],
  customerName: ["customer_name", "customername", "name"],
  phone: ["phone", "phone_number", "phonenumber"],
  email: ["email"],
  vehicle: ["vehicle", "vehicle_model", "vehiclemodel"],
  plate: ["plate", "license_plate", "licenseplate"],
  maintenanceDueDate: [
    "maintenance_due_date",
    "maintenanceduedate",
    "due_date",
    "next_maintenance_date",
    "next_service_date",
  ],
  maintenanceReason: [
    "maintenance_reason",
    "maintenancereason",
    "reason",
    "next_service_reason",
    "service_reason",
  ],
  preferredWorkshop: ["preferred_workshop", "preferredworkshop", "workshop"],
  notes: ["notes", "note"],
};

const requiredFields: Array<{
  field: keyof MaintenanceCsvRow;
  label: string;
}> = [
  { field: "customerId", label: "customer_id" },
  { field: "customerName", label: "customer_name" },
  { field: "phone", label: "phone" },
  { field: "vehicle", label: "vehicle" },
  { field: "maintenanceDueDate", label: "maintenance_due_date" },
  { field: "maintenanceReason", label: "maintenance_reason" },
];

const getVapiPhoneNumberLabel = (phoneNumber: VapiPhoneNumbers[number]) => {
  const record = phoneNumber as unknown as Record<string, unknown>;
  const labelParts = [
    typeof record.name === "string" ? record.name : null,
    typeof record.number === "string" ? record.number : null,
    typeof record.provider === "string" ? record.provider : null,
  ].filter(Boolean);

  return labelParts.length > 0 ? labelParts.join(" - ") : phoneNumber.id;
};

const sampleCsv = [
  requiredFields.map((column) => column.label).join(","),
  "CUST-001,Maria Lopez,+525512345678,Toyota Hilux 2021,2026-06-10,10000 km maintenance",
].join("\n");

const normalizeHeader = (value: string) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

const parseCsvMatrix = (content: string) => {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    const nextChar = content[index + 1];

    if (char === '"' && inQuotes && nextChar === '"') {
      currentCell += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      currentRow.push(currentCell.trim());
      currentCell = "";
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      continue;
    }

    currentCell += char;
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
};

const findColumnIndex = (headers: string[], field: keyof MaintenanceCsvRow) => {
  const aliases = columnAliases[field];
  return headers.findIndex((header) => aliases.includes(header));
};

const parseMaintenanceCsv = (content: string): ParsedCsv => {
  const matrix = parseCsvMatrix(content);
  if (matrix.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }

  const headerRow = matrix[0];
  if (!headerRow) {
    throw new Error("CSV must include a header row.");
  }

  const headers = headerRow.map(normalizeHeader);
  const missingColumns = requiredFields
    .filter((column) => findColumnIndex(headers, column.field) < 0)
    .map((column) => column.label);

  if (missingColumns.length > 0) {
    throw new Error(`Missing required columns: ${missingColumns.join(", ")}`);
  }

  const getValue = (row: string[], field: keyof MaintenanceCsvRow) => {
    const columnIndex = findColumnIndex(headers, field);
    return columnIndex >= 0 ? row[columnIndex]?.trim() ?? "" : "";
  };

  const rows = matrix.slice(1).map((row) => ({
    customerId: getValue(row, "customerId"),
    customerName: getValue(row, "customerName"),
    phone: getValue(row, "phone"),
    email: getValue(row, "email") || undefined,
    vehicle: getValue(row, "vehicle"),
    plate: getValue(row, "plate") || undefined,
    maintenanceDueDate: getValue(row, "maintenanceDueDate"),
    maintenanceReason: getValue(row, "maintenanceReason"),
    preferredWorkshop: getValue(row, "preferredWorkshop") || undefined,
    notes: getValue(row, "notes") || undefined,
  }));

  return {
    rows,
    rowCount: rows.length,
  };
};

const downloadTemplate = () => {
  const blob = new Blob([sampleCsv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "maintenance-outreach-template.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const getToastErrorMessage = (error: unknown, fallback: string) => {
  if (!(error instanceof Error)) {
    return fallback;
  }

  const jsonMatch = error.message.match(/ConvexError:\s*(\{[\s\S]*?\})(?:\s+at|\s*$)/);
  if (jsonMatch?.[1]) {
    try {
      const parsed = JSON.parse(jsonMatch[1]) as { message?: unknown };
      if (typeof parsed.message === "string" && parsed.message.trim()) {
        return parsed.message;
      }
    } catch {
      return fallback;
    }
  }

  if (error.message.startsWith("[CONVEX")) {
    return fallback;
  }

  return error.message || fallback;
};

export const OutreachView = () => {
  const workflow = useQuery(api.private.outreach.getWorkflow);
  const maintenanceEvents = useQuery(api.private.outreach.listMaintenanceEvents, {
    limit: 25,
  });
  const importBatches = useQuery(api.private.outreach.listImportBatches, {
    limit: 5,
  });
  const queueSummary = useQuery(api.private.outreach.getQueueSummary);
  const callJobs = useQuery(api.private.outreach.listCallJobs, {
    limit: 25,
  });
  const ensureDefaultWorkflow = useMutation(
    api.private.outreach.ensureDefaultWorkflow,
  );
  const configureVapiCallSettings = useMutation(
    api.private.outreach.configureVapiCallSettings,
  );
  const importMaintenanceRows = useMutation(
    api.private.outreach.importMaintenanceRows,
  );
  const runEligibilityNow = useMutation(api.private.outreach.runEligibilityNow);
  const queueMaintenanceEventForTest = useMutation(
    api.private.outreach.queueMaintenanceEventForTest,
  );
  const deleteMaintenanceEventForTest = useMutation(
    api.private.outreach.deleteMaintenanceEventForTest,
  );
  const upsertWorkflow = useMutation(api.private.outreach.upsertWorkflow);
  const dispatchPendingCalls = useAction(api.private.outreach.dispatchPendingCalls);
  const getVapiBackendConfigStatus = useAction(
    api.private.vapi.getBackendConfigStatus,
  );
  const getVapiAssistants = useAction(api.private.vapi.getAssistants);
  const getVapiPhoneNumbers = useAction(api.private.vapi.getPhoneNumbers);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [isRunningEligibility, setIsRunningEligibility] = useState(false);
  const [isDispatchingCalls, setIsDispatchingCalls] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSavingRequiredVapiConfig, setIsSavingRequiredVapiConfig] =
    useState(false);
  const [isCheckingVapiBackendConfig, setIsCheckingVapiBackendConfig] =
    useState(false);
  const [isLoadingVapiOptions, setIsLoadingVapiOptions] = useState(false);
  const [vapiOptionsError, setVapiOptionsError] = useState<string | null>(null);
  const [vapiAssistants, setVapiAssistants] = useState<VapiAssistants>([]);
  const [vapiPhoneNumbers, setVapiPhoneNumbers] = useState<VapiPhoneNumbers>([]);
  const [vapiBackendConfig, setVapiBackendConfig] =
    useState<VapiBackendConfigStatus | undefined>(undefined);
  const [callingEventId, setCallingEventId] =
    useState<Id<"maintenanceEvents"> | null>(null);
  const [deletingEventId, setDeletingEventId] =
    useState<Id<"maintenanceEvents"> | null>(null);
  const [settings, setSettings] = useState({
    status: "draft" as WorkflowStatus,
    cronEnabled: false,
    dailyRunTime: "08:00",
    googleCalendarId: "",
    appointmentDurationMinutes: "60",
    vapiAssistantId: "",
    vapiPhoneNumberId: "",
  });
  const isVapiConnected = Boolean(
    vapiBackendConfig?.configured && vapiBackendConfig.valid,
  );
  const hasRequiredVapiCallConfig = Boolean(
    workflow?.vapiAssistantId && workflow.vapiPhoneNumberId,
  );

  useEffect(() => {
    if (!workflow) return;
    setSettings({
      status: workflow.status,
      cronEnabled: workflow.cronEnabled,
      dailyRunTime: workflow.dailyRunTime,
      googleCalendarId: workflow.googleCalendarId ?? "",
      appointmentDurationMinutes: String(workflow.appointmentDurationMinutes ?? 60),
      vapiAssistantId: workflow.vapiAssistantId ?? "",
      vapiPhoneNumberId: workflow.vapiPhoneNumberId ?? "",
    });
  }, [workflow]);

  useEffect(() => {
    let cancelled = false;

    const loadVapiBackendConfig = async () => {
      setIsCheckingVapiBackendConfig(true);
      try {
        const status = await getVapiBackendConfigStatus();
        if (!cancelled) {
          setVapiBackendConfig(status);
        }
      } catch (error) {
        if (!cancelled) {
          setVapiBackendConfig({
            configured: false,
            valid: false,
            missing: [],
            message: getToastErrorMessage(
              error,
              "Could not check Vapi backend configuration.",
            ),
          });
        }
      } finally {
        if (!cancelled) {
          setIsCheckingVapiBackendConfig(false);
        }
      }
    };

    loadVapiBackendConfig();

    return () => {
      cancelled = true;
    };
  }, [getVapiBackendConfigStatus]);

  useEffect(() => {
    let cancelled = false;

    const loadVapiOptions = async () => {
      if (!isVapiConnected) {
        setVapiAssistants([]);
        setVapiPhoneNumbers([]);
        setVapiOptionsError(null);
        setIsLoadingVapiOptions(false);
        return;
      }

      setIsLoadingVapiOptions(true);
      try {
        const [assistants, phoneNumbers] = await Promise.all([
          getVapiAssistants(),
          getVapiPhoneNumbers(),
        ]);

        if (cancelled) return;
        setVapiAssistants(assistants);
        setVapiPhoneNumbers(phoneNumbers);
        setVapiOptionsError(null);
      } catch (error) {
        if (cancelled) return;
        setVapiOptionsError(
          error instanceof Error ? error.message : "Could not load Vapi options.",
        );
      } finally {
        if (!cancelled) {
          setIsLoadingVapiOptions(false);
        }
      }
    };

    loadVapiOptions();

    return () => {
      cancelled = true;
    };
  }, [getVapiAssistants, getVapiPhoneNumbers, isVapiConnected]);

  const handleRecheckVapiBackendConfig = async () => {
    setIsCheckingVapiBackendConfig(true);
    try {
      const status = await getVapiBackendConfigStatus();
      setVapiBackendConfig(status);
      if (status.valid) {
        toast.success("Vapi backend configuration verified.");
      } else {
        toast.error(status.message);
      }
    } catch (error) {
      const message = getToastErrorMessage(
        error,
        "Could not check Vapi backend configuration.",
      );
      setVapiBackendConfig({
        configured: false,
        valid: false,
        missing: [],
        message,
      });
      toast.error(message);
    } finally {
      setIsCheckingVapiBackendConfig(false);
    }
  };

  const handleSaveRequiredVapiConfig = async () => {
    const vapiAssistantId = settings.vapiAssistantId.trim();
    const vapiPhoneNumberId = settings.vapiPhoneNumberId.trim();

    if (!vapiAssistantId || !vapiPhoneNumberId) {
      toast.error("Choose a Vapi assistant and Twilio phone number.");
      return;
    }

    setIsSavingRequiredVapiConfig(true);
    try {
      await configureVapiCallSettings({
        vapiAssistantId,
        vapiPhoneNumberId,
      });
      toast.success("Vapi call settings saved.");
    } catch (error) {
      toast.error(getToastErrorMessage(error, "Failed to save Vapi settings."));
    } finally {
      setIsSavingRequiredVapiConfig(false);
    }
  };

  const handleImport = async () => {
    const file = selectedFiles[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const parsed = parseMaintenanceCsv(await file.text());
      const result = await importMaintenanceRows({
        filename: file.name,
        rows: parsed.rows,
      });

      toast.success(
        `Imported ${result.createdCount} records. ${result.duplicateCount} duplicates, ${result.invalidCount} invalid.`,
      );
      setSelectedFiles([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setIsImporting(false);
    }
  };

  const handleRunEligibility = async () => {
    setIsRunningEligibility(true);
    try {
      const result = await runEligibilityNow({});
      toast.success(
        `Queued ${result.queuedCount} jobs. Checked ${result.checkedCount}, skipped ${result.skippedCount}.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Run failed.");
    } finally {
      setIsRunningEligibility(false);
    }
  };

  const handleDispatchCalls = async () => {
    setIsDispatchingCalls(true);
    try {
      const result = await dispatchPendingCalls({ limit: 1 });
      if (result.startedCount > 0) {
        toast.success(`Started ${result.startedCount} test call.`);
      } else if (result.skippedReason === "capacity_reached") {
        toast.info("No call started because the voice flow is at capacity.");
      } else if (result.skippedReason === "vapi_phone_number_must_be_twilio") {
        toast.error("Dispatch blocked. Configure a Twilio-imported Vapi phone number.");
      } else if (result.skippedReason === "vapi_phone_number_not_found") {
        toast.error("Dispatch blocked. The configured Vapi phone number ID was not found.");
      } else if (
        result.skippedReason === "vapi_phone_number_verification_failed"
      ) {
        toast.error("Dispatch blocked. Vapi could not verify the phone number provider.");
      } else if (result.skippedReason === "missing_vapi_private_key") {
        toast.error("Dispatch blocked. Configure Vapi API keys in Convex env.");
      } else if (result.skippedReason === "missing_vapi_call_config") {
        toast.error("Configure the Vapi assistant and Twilio phone number before dispatching.");
      } else {
        toast.info("No pending calls are ready to dispatch.");
      }
      if (result.failedCount > 0) {
        toast.error(`${result.failedCount} call could not be started.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dispatch failed.");
    } finally {
      setIsDispatchingCalls(false);
    }
  };

  const handleTestCall = async (maintenanceEventId: Id<"maintenanceEvents">) => {
    setCallingEventId(maintenanceEventId);
    try {
      await queueMaintenanceEventForTest({ maintenanceEventId });
      const result = await dispatchPendingCalls({ limit: 1 });

      if (result.startedCount > 0) {
        toast.success("Started test call for this client.");
      } else if (result.skippedReason === "capacity_reached") {
        toast.info("The call was queued, but the voice flow is at capacity.");
      } else if (result.skippedReason === "vapi_phone_number_must_be_twilio") {
        toast.error("Call queued, but dispatch is blocked by the Vapi phone number.");
      } else if (result.skippedReason === "missing_vapi_private_key") {
        toast.error("Call queued. Configure Vapi API keys in Convex env.");
      } else if (result.skippedReason === "missing_vapi_call_config") {
        toast.error("Call queued. Configure Vapi assistant and Twilio phone number.");
      } else {
        toast.info("Call queued, but no pending call was dispatched.");
      }

      if (result.failedCount > 0) {
        toast.error(`${result.failedCount} call could not be started.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Test call failed.");
    } finally {
      setCallingEventId(null);
    }
  };

  const handleDeleteEvent = async (maintenanceEventId: Id<"maintenanceEvents">) => {
    const confirmed = window.confirm(
      "Delete this imported test client and its local call/appointment records?",
    );
    if (!confirmed) return;

    setDeletingEventId(maintenanceEventId);
    try {
      await deleteMaintenanceEventForTest({ maintenanceEventId });
      toast.success("Imported test client deleted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setDeletingEventId(null);
    }
  };

  const handleSaveSettings = async () => {
    if (!workflow) return;

    setIsSavingSettings(true);
    try {
      await upsertWorkflow({
        name: workflow.name,
        status: settings.status,
        manualEnabled: workflow.manualEnabled,
        cronEnabled: settings.cronEnabled,
        dailyRunTime: settings.dailyRunTime,
        timezone: workflow.timezone,
        enabledWeekdays: workflow.enabledWeekdays,
        allowedCallStart: workflow.allowedCallStart,
        allowedCallEnd: workflow.allowedCallEnd,
        daysBeforeDue: workflow.daysBeforeDue,
        maxConcurrentCalls: workflow.maxConcurrentCalls,
        maxCallsPerMinute: workflow.maxCallsPerMinute,
        maxAttempts: workflow.maxAttempts,
        retryDelayHours: workflow.retryDelayHours,
        googleCalendarId: settings.googleCalendarId.trim() || undefined,
        appointmentDurationMinutes: Number(settings.appointmentDurationMinutes) || 60,
        vapiAssistantId: settings.vapiAssistantId.trim() || undefined,
        vapiPhoneNumberId: settings.vapiPhoneNumberId.trim() || undefined,
        requiredPhoneNumberProvider: "twilio",
        slotLookaheadDays: workflow.slotLookaheadDays,
        slotsToOffer: workflow.slotsToOffer,
      });
      toast.success("Voice flow settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Settings save failed.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const isLoading =
    workflow === undefined ||
    maintenanceEvents === undefined ||
    importBatches === undefined ||
    queueSummary === undefined ||
    callJobs === undefined ||
    vapiBackendConfig === undefined;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-muted p-6">
        <div className="mx-auto flex min-h-[60vh] w-full max-w-6xl items-center justify-center">
          <p className="text-muted-foreground text-sm">Loading voice flow...</p>
        </div>
      </div>
    );
  }

  if (!isVapiConnected) {
    const missingEnv = vapiBackendConfig?.missing ?? [];
    const configMessage =
      vapiBackendConfig?.message ??
      "Vapi backend environment variables are not configured.";

    return (
      <div className="min-h-screen bg-muted p-6">
        <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-5xl items-center justify-center">
          <section className="w-full overflow-hidden rounded-lg border bg-background">
            <div className="grid md:grid-cols-[1fr_420px]">
              <div className="space-y-6 p-8">
                <div className="flex size-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <PlugIcon className="size-6" />
                </div>
                <div>
                  <Badge variant="outline">Required setup</Badge>
                  <h1 className="mt-4 text-2xl font-semibold md:text-4xl">
                    Configure Vapi on the backend
                  </h1>
                  <p className="mt-3 max-w-xl text-muted-foreground">
                    Voice Flows needs Vapi API keys in Convex environment
                    variables before it can load assistants, phone numbers, and
                    place outbound calls.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border p-4">
                    <PhoneCallIcon className="size-4 text-primary" />
                    <p className="mt-3 text-sm font-medium">Assistants</p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      Load the agent that places calls.
                    </p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <CalendarClockIcon className="size-4 text-primary" />
                    <p className="mt-3 text-sm font-medium">Scheduling</p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      Keep appointment flow settings locked to a bot.
                    </p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <CheckCircle2Icon className="size-4 text-primary" />
                    <p className="mt-3 text-sm font-medium">Validation</p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      Test backend keys before showing the workflow.
                    </p>
                  </div>
                </div>
              </div>
              <div className="border-t bg-muted/40 p-8 md:border-l md:border-t-0">
                <div className="space-y-5">
                  <div>
                    <h2 className="font-medium">Backend environment</h2>
                    <p className="mt-1 text-muted-foreground text-sm">
                      Add these values to Convex, then recheck the configuration.
                    </p>
                  </div>
                  <div className="rounded-lg border bg-background p-4">
                    <p className="text-sm font-medium">
                      {vapiBackendConfig?.configured
                        ? "Vapi keys were found but could not be validated."
                        : "Vapi keys are missing on the backend."}
                    </p>
                    <p className="mt-2 text-muted-foreground text-sm">
                      {configMessage}
                    </p>
                    {missingEnv.length > 0 ? (
                      <div className="mt-4 space-y-2">
                        {missingEnv.map((envName) => (
                          <code
                            key={envName}
                            className="block rounded-md bg-muted px-3 py-2 text-xs"
                          >
                            {envName}
                          </code>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border bg-background p-4">
                    <p className="text-sm font-medium">Convex commands</p>
                    <div className="mt-3 space-y-2">
                      <code className="block rounded-md bg-muted px-3 py-2 text-xs">
                        npx convex env set VAPI_PUBLIC_API_KEY "..."
                      </code>
                      <code className="block rounded-md bg-muted px-3 py-2 text-xs">
                        npx convex env set VAPI_PRIVATE_API_KEY "..."
                      </code>
                    </div>
                  </div>
                  <Button
                    className="w-full"
                    type="button"
                    onClick={handleRecheckVapiBackendConfig}
                    disabled={isCheckingVapiBackendConfig}
                  >
                    <PlugIcon className="size-4" />
                    {isCheckingVapiBackendConfig
                      ? "Checking..."
                      : "Recheck backend configuration"}
                  </Button>
                  <p className="text-muted-foreground text-xs">
                    The app verifies the private key by loading assistants and
                    phone numbers from Vapi.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (!hasRequiredVapiCallConfig) {
    return (
      <div className="min-h-screen bg-muted p-6">
        <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-5xl items-center justify-center">
          <section className="w-full overflow-hidden rounded-lg border bg-background">
            <div className="grid md:grid-cols-[1fr_420px]">
              <div className="space-y-6 p-8">
                <div className="flex size-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <PhoneCallIcon className="size-6" />
                </div>
                <div>
                  <Badge variant="outline">Step 2 of 2</Badge>
                  <h1 className="mt-4 text-2xl font-semibold md:text-4xl">
                    Choose the Vapi call setup
                  </h1>
                  <p className="mt-3 max-w-xl text-muted-foreground">
                    Select the assistant that should make outreach calls and the
                    Twilio phone number imported into Vapi. Voice Flows stays
                    locked until both are saved.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border p-4">
                    <CheckCircle2Icon className="size-4 text-primary" />
                    <p className="mt-3 text-sm font-medium">Vapi connected</p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      API keys are saved and can load account resources.
                    </p>
                  </div>
                  <div className="rounded-lg border p-4">
                    <PhoneCallIcon className="size-4 text-primary" />
                    <p className="mt-3 text-sm font-medium">Twilio required</p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      Outbound calls use a Twilio number imported into Vapi.
                    </p>
                  </div>
                </div>
              </div>
              <div className="border-t bg-muted/40 p-8 md:border-l md:border-t-0">
                <div className="space-y-5">
                  <div>
                    <h2 className="font-medium">Call configuration</h2>
                    <p className="mt-1 text-muted-foreground text-sm">
                      These values are required before the workflow controls are
                      available.
                    </p>
                  </div>
                  <label className="flex flex-col gap-2 text-sm">
                    <span className="font-medium">Vapi assistant</span>
                    <Select
                      value={settings.vapiAssistantId}
                      onValueChange={(value) =>
                        setSettings((current) => ({
                          ...current,
                          vapiAssistantId: value,
                        }))
                      }
                      disabled={isLoadingVapiOptions || vapiAssistants.length === 0}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            isLoadingVapiOptions
                              ? "Loading assistants..."
                              : "Select a Vapi assistant"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {settings.vapiAssistantId &&
                          !vapiAssistants.some(
                            (assistant) => assistant.id === settings.vapiAssistantId,
                          ) && (
                            <SelectItem value={settings.vapiAssistantId}>
                              Current assistant ({settings.vapiAssistantId})
                            </SelectItem>
                          )}
                        {vapiAssistants.map((assistant) => (
                          <SelectItem key={assistant.id} value={assistant.id}>
                            {assistant.name || "Unnamed assistant"} -{" "}
                            {assistant.model?.model || "Unknown model"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="flex flex-col gap-2 text-sm">
                    <span className="font-medium">Twilio Vapi phone number</span>
                    <Select
                      value={settings.vapiPhoneNumberId}
                      onValueChange={(value) =>
                        setSettings((current) => ({
                          ...current,
                          vapiPhoneNumberId: value,
                        }))
                      }
                      disabled={isLoadingVapiOptions || vapiPhoneNumbers.length === 0}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={
                            isLoadingVapiOptions
                              ? "Loading phone numbers..."
                              : "Select a Vapi phone number"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {settings.vapiPhoneNumberId &&
                          !vapiPhoneNumbers.some(
                            (phoneNumber) =>
                              phoneNumber.id === settings.vapiPhoneNumberId,
                          ) && (
                            <SelectItem value={settings.vapiPhoneNumberId}>
                              Current phone number ({settings.vapiPhoneNumberId})
                            </SelectItem>
                          )}
                        {vapiPhoneNumbers.map((phoneNumber) => (
                          <SelectItem key={phoneNumber.id} value={phoneNumber.id}>
                            {getVapiPhoneNumberLabel(phoneNumber)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  {vapiOptionsError ? (
                    <p className="text-destructive text-sm">{vapiOptionsError}</p>
                  ) : null}
                  <Button
                    className="w-full"
                    type="button"
                    onClick={handleSaveRequiredVapiConfig}
                    disabled={
                      isSavingRequiredVapiConfig ||
                      isLoadingVapiOptions ||
                      !settings.vapiAssistantId ||
                      !settings.vapiPhoneNumberId
                    }
                  >
                    <SaveIcon className="size-4" />
                    {isSavingRequiredVapiConfig
                      ? "Saving..."
                      : "Save call configuration"}
                  </Button>
                  <p className="text-muted-foreground text-xs">
                    You can change these selections later from Voice Flow
                    settings.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted p-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold md:text-4xl">Voice Flows</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Create and run voice-agent flows for maintenance appointment outreach.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" asChild>
              <Link href="/outreach/agent">
                <PhoneCallIcon className="size-4" />
                Appointment flow
              </Link>
            </Button>
            <Button variant="outline" onClick={downloadTemplate}>
              <DownloadIcon className="size-4" />
              CSV template
            </Button>
          </div>
        </div>

        <section className="rounded-lg border-2 border-primary bg-background">
          <div className="flex flex-col gap-4 p-6 md:flex-row md:items-start md:justify-between">
            <div className="flex gap-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PhoneCallIcon className="size-5" />
              </div>
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge>Selected</Badge>
                  <Badge variant="outline">Only flow available</Badge>
                  <Badge variant="secondary">Locked</Badge>
                  <Badge variant="outline">Twilio required</Badge>
                </div>
                <h2 className="text-xl font-semibold">
                  Maintenance Appointment Voice Flow
                </h2>
                <p className="mt-2 max-w-3xl text-muted-foreground text-sm leading-relaxed">
                  This is the current voice flow for the bot. It imports
                  maintenance customers, queues eligible calls, calls through
                  Vapi, offers appointment slots, and books the selected
                  workshop appointment.
                </p>
              </div>
            </div>
            <Button variant="outline" asChild>
              <Link href="/outreach/agent">
                <PhoneCallIcon className="size-4" />
                View flow
              </Link>
            </Button>
          </div>
          <div className="grid border-t md:grid-cols-4">
            <div className="flex items-center gap-3 border-b p-4 md:border-b-0 md:border-r">
              <CheckCircle2Icon className="size-4 text-primary" />
              <div>
                <p className="text-muted-foreground text-xs">Template</p>
                <p className="text-sm font-medium">Workshop maintenance</p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-b p-4 md:border-b-0 md:border-r">
              <PhoneCallIcon className="size-4 text-primary" />
              <div>
                <p className="text-muted-foreground text-xs">Channel</p>
                <p className="text-sm font-medium">Vapi phone call</p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-b p-4 md:border-b-0 md:border-r">
              <CalendarClockIcon className="size-4 text-primary" />
              <div>
                <p className="text-muted-foreground text-xs">Trigger</p>
                <p className="text-sm font-medium">Manual + daily cron</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4">
              <LockIcon className="size-4 text-primary" />
              <div>
                <p className="text-muted-foreground text-xs">Selection</p>
                <p className="text-sm font-medium">Pre-selected</p>
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <section className="rounded-lg border bg-background">
            <div className="border-b px-6 py-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheetIcon className="size-4" />
                <h2 className="font-medium">CSV Import</h2>
              </div>
              <p className="mt-1 text-muted-foreground text-sm">
                Upload up to 1,000 maintenance rows. Calls are not started by this import.
              </p>
            </div>
            <div className="space-y-4 p-6">
              <Dropzone
                accept={{ "text/csv": [".csv"] }}
                disabled={isImporting}
                maxFiles={1}
                onDrop={(files) => setSelectedFiles(files)}
                src={selectedFiles}
              >
                <DropzoneEmptyState />
                <DropzoneContent />
              </Dropzone>
              <div className="flex justify-end">
                <Button
                  onClick={handleImport}
                  disabled={selectedFiles.length === 0 || isImporting}
                >
                  <UploadIcon className="size-4" />
                  {isImporting ? "Importing..." : "Import CSV"}
                </Button>
              </div>
            </div>
          </section>

          <section className="rounded-lg border bg-background">
            <div className="border-b px-6 py-4">
              <div className="flex items-center gap-2">
                <PhoneCallIcon className="size-4" />
                <h2 className="font-medium">Voice Flow Foundation</h2>
              </div>
              <p className="mt-1 text-muted-foreground text-sm">
                Default voice flow settings are created for the current bot.
              </p>
            </div>
            <div className="space-y-4 p-6">
              {workflow ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Status</span>
                    <Badge variant="outline">{workflow.status}</Badge>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Manual run</span>
                    <Badge variant={workflow.manualEnabled ? "default" : "outline"}>
                      {workflow.manualEnabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Cron option</span>
                    <Badge variant={workflow.cronEnabled ? "default" : "outline"}>
                      {workflow.cronEnabled ? workflow.dailyRunTime : "Off"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Days before due</span>
                    <span className="text-sm">{workflow.daysBeforeDue}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Max attempts</span>
                    <span className="text-sm">{workflow.maxAttempts}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-sm">Phone provider</span>
                    <Badge variant="outline">Twilio imported</Badge>
                  </div>
                  <div className="space-y-3 border-t pt-4">
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Flow status</span>
                      <select
                        className="h-9 rounded-md border bg-background px-3"
                        value={settings.status}
                        onChange={(event) =>
                          setSettings((current) => ({
                            ...current,
                            status: event.target.value as WorkflowStatus,
                          }))
                        }
                      >
                        <option value="draft">Draft</option>
                        <option value="enabled">Enabled</option>
                        <option value="paused">Paused</option>
                        <option value="disabled">Disabled</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Daily cron</span>
                      <input
                        type="checkbox"
                        checked={settings.cronEnabled}
                        onChange={(event) =>
                          setSettings((current) => ({
                            ...current,
                            cronEnabled: event.target.checked,
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Daily run time</span>
                      <input
                        className="h-9 rounded-md border bg-background px-3"
                        type="time"
                        value={settings.dailyRunTime}
                        onChange={(event) =>
                          setSettings((current) => ({
                            ...current,
                            dailyRunTime: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Google Calendar ID</span>
                      <input
                        className="h-9 rounded-md border bg-background px-3"
                        value={settings.googleCalendarId}
                        onChange={(event) =>
                          setSettings((current) => ({
                            ...current,
                            googleCalendarId: event.target.value,
                          }))
                        }
                        placeholder="primary"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Appointment duration</span>
                      <input
                        className="h-9 rounded-md border bg-background px-3"
                        min={15}
                        step={15}
                        type="number"
                        value={settings.appointmentDurationMinutes}
                        onChange={(event) =>
                          setSettings((current) => ({
                            ...current,
                            appointmentDurationMinutes: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">Vapi assistant ID</span>
                      <Select
                        value={settings.vapiAssistantId}
                        onValueChange={(value) =>
                          setSettings((current) => ({
                            ...current,
                            vapiAssistantId: value,
                          }))
                        }
                        disabled={
                          !isVapiConnected ||
                          isLoadingVapiOptions ||
                          vapiAssistants.length === 0
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue
                            placeholder={
                              isLoadingVapiOptions
                                ? "Loading assistants..."
                                : isVapiConnected
                                  ? "Select a Vapi assistant"
                                  : "Connect Vapi first"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {settings.vapiAssistantId &&
                            !vapiAssistants.some(
                              (assistant) => assistant.id === settings.vapiAssistantId,
                            ) && (
                              <SelectItem value={settings.vapiAssistantId}>
                                Current assistant ({settings.vapiAssistantId})
                              </SelectItem>
                            )}
                          {vapiAssistants.map((assistant) => (
                            <SelectItem key={assistant.id} value={assistant.id}>
                              {assistant.name || "Unnamed assistant"} -{" "}
                              {assistant.model?.model || "Unknown model"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-muted-foreground text-xs">
                        Choose the Vapi assistant that should place outreach calls.
                      </span>
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-muted-foreground">
                        Twilio Vapi phone number ID
                      </span>
                      <Select
                        value={settings.vapiPhoneNumberId}
                        onValueChange={(value) =>
                          setSettings((current) => ({
                            ...current,
                            vapiPhoneNumberId: value,
                          }))
                        }
                        disabled={
                          !isVapiConnected ||
                          isLoadingVapiOptions ||
                          vapiPhoneNumbers.length === 0
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue
                            placeholder={
                              isLoadingVapiOptions
                                ? "Loading phone numbers..."
                                : isVapiConnected
                                  ? "Select a Vapi phone number"
                                  : "Connect Vapi first"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {settings.vapiPhoneNumberId &&
                            !vapiPhoneNumbers.some(
                              (phoneNumber) =>
                                phoneNumber.id === settings.vapiPhoneNumberId,
                            ) && (
                              <SelectItem value={settings.vapiPhoneNumberId}>
                                Current phone number ({settings.vapiPhoneNumberId})
                              </SelectItem>
                            )}
                          {vapiPhoneNumbers.map((phoneNumber) => (
                            <SelectItem key={phoneNumber.id} value={phoneNumber.id}>
                              {getVapiPhoneNumberLabel(phoneNumber)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-muted-foreground text-xs">
                        Outbound calls are blocked unless this ID belongs to a
                        Twilio number imported into Vapi.
                      </span>
                    </label>
                    {vapiOptionsError ? (
                      <p className="text-destructive text-xs">{vapiOptionsError}</p>
                    ) : null}
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={handleSaveSettings}
                      disabled={isSavingSettings}
                    >
                      <SaveIcon className="size-4" />
                      {isSavingSettings ? "Saving..." : "Save settings"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-muted-foreground text-sm">
                    No voice flow has been initialized for this bot yet.
                  </p>
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() =>
                      ensureDefaultWorkflow({})
                        .then(() => toast.success("Voice flow initialized."))
                        .catch(() => toast.error("Failed to initialize voice flow."))
                    }
                  >
                    <CalendarClockIcon className="size-4" />
                    Initialize voice flow
                  </Button>
                </div>
              )}
            </div>
          </section>
        </div>

        <section className="rounded-lg border bg-background">
          <div className="flex flex-col gap-4 border-b px-6 py-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-medium">Queue Dashboard</h2>
              <p className="mt-1 text-muted-foreground text-sm">
                Create pending jobs, then dispatch a controlled test call through Vapi.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                onClick={handleRunEligibility}
                disabled={isRunningEligibility || !workflow?.manualEnabled}
              >
                <PlayIcon className="size-4" />
                {isRunningEligibility ? "Running..." : "Run now"}
              </Button>
              <Button
                variant="outline"
                onClick={handleDispatchCalls}
                disabled={
                  isDispatchingCalls ||
                  !isVapiConnected ||
                  !workflow ||
                  (queueSummary?.jobCounts.pending ?? 0) === 0
                }
              >
                <PhoneCallIcon className="size-4" />
                {isDispatchingCalls ? "Dispatching..." : "Dispatch 1 call"}
              </Button>
            </div>
          </div>
          <div className="grid gap-3 p-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border p-4">
              <p className="text-muted-foreground text-sm">Imported</p>
              <p className="mt-2 text-2xl font-semibold">
                {queueSummary?.eventCounts.imported ?? 0}
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-muted-foreground text-sm">Not queued</p>
              <p className="mt-2 text-2xl font-semibold">
                {queueSummary?.eventCounts.notQueued ?? 0}
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-muted-foreground text-sm">Pending jobs</p>
              <p className="mt-2 text-2xl font-semibold">
                {queueSummary?.jobCounts.pending ?? 0}
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-muted-foreground text-sm">Booked</p>
              <p className="mt-2 text-2xl font-semibold">
                {queueSummary?.eventCounts.booked ?? 0}
              </p>
            </div>
          </div>
          <div className="grid gap-3 px-6 pb-6 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-muted-foreground text-xs">Dialing</p>
              <p className="mt-1 font-medium">{queueSummary?.jobCounts.dialing ?? 0}</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-muted-foreground text-xs">In progress</p>
              <p className="mt-1 font-medium">
                {queueSummary?.jobCounts.inProgress ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-muted-foreground text-xs">No answer</p>
              <p className="mt-1 font-medium">
                {queueSummary?.jobCounts.noAnswer ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-muted-foreground text-xs">Failed</p>
              <p className="mt-1 font-medium">{queueSummary?.jobCounts.failed ?? 0}</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-muted-foreground text-xs">Needs human</p>
              <p className="mt-1 font-medium">
                {queueSummary?.jobCounts.needsHuman ?? 0}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-lg border bg-background">
          <div className="border-b px-6 py-4">
            <h2 className="font-medium">Recent Call Jobs</h2>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-6 py-4">Customer</TableHead>
                <TableHead className="px-6 py-4">Phone</TableHead>
                <TableHead className="px-6 py-4">Due date</TableHead>
                <TableHead className="px-6 py-4">Attempt</TableHead>
                <TableHead className="px-6 py-4">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    Loading call queue...
                  </TableCell>
                </TableRow>
              ) : callJobs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    No call jobs queued yet.
                  </TableCell>
                </TableRow>
              ) : (
                callJobs.map((job) => (
                  <TableRow key={job._id}>
                    <TableCell className="px-6 py-4">
                      <div className="flex flex-col">
                        <span>{job.customer?.name ?? "Unknown"}</span>
                        <span className="text-muted-foreground text-xs">
                          {job.vehicle?.vehicle ?? "Unknown vehicle"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {job.customer?.phone ?? "Unknown"}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {job.maintenanceEvent
                        ? new Date(job.maintenanceEvent.dueDate).toLocaleDateString()
                        : "Unknown"}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {job.attemptCount}/{job.maxAttempts}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      <Badge variant="outline">{job.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>

        <section className="rounded-lg border bg-background">
          <div className="border-b px-6 py-4">
            <h2 className="font-medium">Imported Maintenance Events</h2>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-6 py-4">Customer</TableHead>
                <TableHead className="px-6 py-4">Phone</TableHead>
                <TableHead className="px-6 py-4">Vehicle</TableHead>
                <TableHead className="px-6 py-4">Due date</TableHead>
                <TableHead className="px-6 py-4">Reason</TableHead>
                <TableHead className="px-6 py-4">Status</TableHead>
                <TableHead className="px-6 py-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    Loading outreach data...
                  </TableCell>
                </TableRow>
              ) : maintenanceEvents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    No maintenance events imported yet.
                  </TableCell>
                </TableRow>
              ) : (
                maintenanceEvents.map((event) => (
                  <TableRow key={event._id}>
                    <TableCell className="px-6 py-4">
                      {event.customer?.name ?? "Unknown"}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {event.customer?.phone ?? "Unknown"}
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      <div className="flex flex-col">
                        <span>{event.vehicle?.vehicle ?? "Unknown"}</span>
                        {event.vehicle?.plate ? (
                          <span className="text-muted-foreground text-xs">
                            {event.vehicle.plate}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      {new Date(event.dueDate).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="px-6 py-4">{event.reason}</TableCell>
                    <TableCell className="px-6 py-4">
                      <div className="flex flex-col items-start gap-1">
                        {event.latestCallJob ? (
                          <Badge variant="outline">
                            Call: {event.latestCallJob.status}
                          </Badge>
                        ) : null}
                        <Badge variant="secondary">{event.outreachStatus}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleTestCall(event._id)}
                          disabled={
                            callingEventId !== null ||
                            deletingEventId !== null ||
                            isDispatchingCalls
                          }
                        >
                          <PhoneCallIcon className="size-4" />
                          {callingEventId === event._id ? "Calling..." : "Call"}
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleDeleteEvent(event._id)}
                          disabled={
                            callingEventId !== null || deletingEventId !== null
                          }
                          aria-label={`Delete ${event.customer?.name ?? "imported client"}`}
                        >
                          <Trash2Icon className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>

        {importBatches && importBatches.length > 0 ? (
          <section className="rounded-lg border bg-background">
            <div className="border-b px-6 py-4">
              <h2 className="font-medium">Recent Imports</h2>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-6 py-4">File</TableHead>
                  <TableHead className="px-6 py-4">Rows</TableHead>
                  <TableHead className="px-6 py-4">Created</TableHead>
                  <TableHead className="px-6 py-4">Duplicates</TableHead>
                  <TableHead className="px-6 py-4">Invalid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {importBatches.map((batch) => (
                  <TableRow key={batch._id}>
                    <TableCell className="px-6 py-4">{batch.filename}</TableCell>
                    <TableCell className="px-6 py-4">{batch.totalRows}</TableCell>
                    <TableCell className="px-6 py-4">{batch.createdCount}</TableCell>
                    <TableCell className="px-6 py-4">{batch.duplicateCount}</TableCell>
                    <TableCell className="px-6 py-4">{batch.invalidCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        ) : null}
      </div>
    </div>
  );
};
