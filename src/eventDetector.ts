import { ContextAtom, Person, getRecentAtoms } from "./stm";

export interface Alert {
  type: "hazard" | "enrolled_face" | "anomaly" | "ongoing_command";
  message: string;
  confidence: number;
  timestamp: string;
}

// In-memory state for event detection
const recentAlerts: Map<string, number> = new Map(); // Track last alert time by key for debouncing
const DEBOUNCE_MS = 5000; // Don't alert on same event more than once per 5 seconds

// Ongoing commands (user can add these via API later)
const ongoingCommands: Array<{
  id: string;
  command: string;
  condition: string; // What to look for (e.g., "restaurant", "bathroom")
}> = [];

/**
 * Check if a person matches an enrolled face.
 * For now, we use id_hint from vision analysis.
 * Later this can be enhanced with actual face recognition.
 */
function isEnrolledFace(person: Person): string | null {
  if (person.id_hint && person.id_hint.startsWith("enrolled:")) {
    return person.id_hint.replace("enrolled:", "");
  }
  return null;
}

/**
 * Check if an ongoing command condition is satisfied.
 */
function checkOngoingCommands(atom: ContextAtom): Alert[] {
  const alerts: Alert[] = [];
  const now = Date.now();

  for (const cmd of ongoingCommands) {
    const alertKey = `ongoing_${cmd.id}`;
    const lastAlert = recentAlerts.get(alertKey) || 0;
    if (now - lastAlert < DEBOUNCE_MS) continue; // Debounce

    // Check scene description
    const sceneLower = atom.scene.toLowerCase();
    if (sceneLower.includes(cmd.condition.toLowerCase())) {
      alerts.push({
        type: "ongoing_command",
        message: `Found ${cmd.condition}: ${atom.scene}`,
        confidence: 0.8,
        timestamp: atom.ts,
      });
      recentAlerts.set(alertKey, now);
    }

    // Check objects
    for (const obj of atom.objects as Array<{ label?: string }>) {
      if (obj.label?.toLowerCase().includes(cmd.condition.toLowerCase())) {
        alerts.push({
          type: "ongoing_command",
          message: `Found ${cmd.condition}: ${obj.label}`,
          confidence: 0.8,
          timestamp: atom.ts,
        });
        recentAlerts.set(alertKey, now);
        break;
      }
    }
  }

  return alerts;
}

/**
 * Detect events from a new context atom and return alerts.
 */
export function detectEvents(atom: ContextAtom): Alert[] {
  const alerts: Alert[] = [];
  const now = Date.now();

  // 1. Check for hazards
  for (const hazard of atom.hazards as Array<{ type?: string; why?: string; confidence?: number }>) {
    if (hazard.confidence && hazard.confidence > 0.6) {
      const alertKey = `hazard_${hazard.type}`;
      const lastAlert = recentAlerts.get(alertKey) || 0;
      if (now - lastAlert < DEBOUNCE_MS) continue; // Debounce

      alerts.push({
        type: "hazard",
        message: `Hazard detected: ${hazard.type}. ${hazard.why || ""}`,
        confidence: hazard.confidence,
        timestamp: atom.ts,
      });
      recentAlerts.set(alertKey, now);
    }
  }

  // 2. Check for enrolled faces
  for (const person of atom.people) {
    const enrolledName = isEnrolledFace(person);
    if (enrolledName && person.confidence > 0.7) {
      const alertKey = `face_${enrolledName}`;
      const lastAlert = recentAlerts.get(alertKey) || 0;
      if (now - lastAlert < DEBOUNCE_MS) continue; // Debounce

      alerts.push({
        type: "enrolled_face",
        message: `${enrolledName} is visible`,
        confidence: person.confidence,
        timestamp: atom.ts,
      });
      recentAlerts.set(alertKey, now);
    }
  }

  // 3. Check for anomalies
  for (const anomaly of atom.anomalies as Array<{
    what?: string;
    why_interesting?: string;
    confidence?: number;
  }>) {
    if (anomaly.confidence && anomaly.confidence > 0.7) {
      const alertKey = `anomaly_${anomaly.what}`;
      const lastAlert = recentAlerts.get(alertKey) || 0;
      if (now - lastAlert < DEBOUNCE_MS * 2) continue; // Longer debounce for anomalies

      alerts.push({
        type: "anomaly",
        message: `Notable: ${anomaly.what}. ${anomaly.why_interesting || ""}`,
        confidence: anomaly.confidence,
        timestamp: atom.ts,
      });
      recentAlerts.set(alertKey, now);
    }
  }

  // 4. Check ongoing commands
  const commandAlerts = checkOngoingCommands(atom);
  alerts.push(...commandAlerts);

  return alerts;
}

/**
 * Add an ongoing command (e.g., "tell me when you see a restaurant").
 */
export function addOngoingCommand(command: string, condition: string): string {
  const id = `cmd_${Date.now()}`;
  ongoingCommands.push({ id, command, condition });
  return id;
}

/**
 * Remove an ongoing command.
 */
export function removeOngoingCommand(id: string): boolean {
  const index = ongoingCommands.findIndex((cmd) => cmd.id === id);
  if (index >= 0) {
    ongoingCommands.splice(index, 1);
    return true;
  }
  return false;
}

/**
 * Get all active ongoing commands.
 */
export function getOngoingCommands() {
  return ongoingCommands;
}

