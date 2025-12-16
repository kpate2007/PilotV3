import fs from "fs";
import path from "path";

export interface Contact {
  id: string;
  name: string;
  description: string;
  faceEmbedding: Float32Array; // Face recognition embedding
  enrolledAt: string; // ISO timestamp
}

// Interface for serialized contact (for JSON storage)
interface SerializedContact {
  id: string;
  name: string;
  description: string;
  faceEmbedding: number[]; // Array of numbers (Float32Array serialized)
  enrolledAt: string;
}

// Path to contacts storage file
const CONTACTS_FILE = path.join(process.cwd(), "data", "contacts.json");

// Ensure data directory exists
const dataDir = path.dirname(CONTACTS_FILE);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// In-memory contact storage
let contacts: Contact[] = [];

/**
 * Load contacts from disk on startup.
 */
function loadContactsFromDisk(): void {
  try {
    if (fs.existsSync(CONTACTS_FILE)) {
      const fileContent = fs.readFileSync(CONTACTS_FILE, "utf-8");
      const serializedContacts: SerializedContact[] = JSON.parse(fileContent);
      
      // Convert serialized contacts back to Contact objects with Float32Array
      contacts = serializedContacts.map((sc) => ({
        id: sc.id,
        name: sc.name,
        description: sc.description,
        faceEmbedding: new Float32Array(sc.faceEmbedding),
        enrolledAt: sc.enrolledAt,
      }));
      
      // eslint-disable-next-line no-console
      console.log(`Loaded ${contacts.length} contacts from disk`);
    } else {
      // eslint-disable-next-line no-console
      console.log("No existing contacts file found, starting with empty contacts");
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Error loading contacts from disk:", error);
    // Continue with empty contacts array if loading fails
    contacts = [];
  }
}

/**
 * Save contacts to disk.
 */
function saveContactsToDisk(): void {
  try {
    // Convert contacts to serializable format
    const serializedContacts: SerializedContact[] = contacts.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      faceEmbedding: Array.from(c.faceEmbedding), // Convert Float32Array to regular array
      enrolledAt: c.enrolledAt,
    }));
    
    // Write to file atomically (write to temp file then rename)
    const tempFile = CONTACTS_FILE + ".tmp";
    fs.writeFileSync(tempFile, JSON.stringify(serializedContacts, null, 2), "utf-8");
    fs.renameSync(tempFile, CONTACTS_FILE);
    
    // eslint-disable-next-line no-console
    console.log(`Saved ${contacts.length} contacts to disk`);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Error saving contacts to disk:", error);
    // Don't throw - allow app to continue even if saving fails
  }
}

// Load contacts on module initialization
loadContactsFromDisk();

/**
 * Add a new contact with face embedding.
 */
export function addContact(
  name: string,
  description: string,
  faceEmbedding: Float32Array
): Contact {
  const contact: Contact = {
    id: `contact_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name,
    description,
    faceEmbedding,
    enrolledAt: new Date().toISOString(),
  };
  contacts.push(contact);
  saveContactsToDisk(); // Persist to disk
  return contact;
}

/**
 * Get a contact by ID.
 */
export function getContact(id: string): Contact | undefined {
  return contacts.find((c) => c.id === id);
}

/**
 * Get all contacts.
 */
export function getAllContacts(): Contact[] {
  return [...contacts]; // Return copy to prevent external mutation
}

/**
 * Delete a contact by ID.
 */
export function deleteContact(id: string): boolean {
  const index = contacts.findIndex((c) => c.id === id);
  if (index >= 0) {
    contacts.splice(index, 1);
    saveContactsToDisk(); // Persist to disk
    return true;
  }
  return false;
}

/**
 * Find the best matching contact for a given face embedding.
 * Returns the contact and similarity score if above threshold.
 */
export function findBestMatch(
  embedding: Float32Array,
  threshold: number = 0.6
): { contact: Contact; similarity: number } | null {
  let bestMatch: { contact: Contact; similarity: number } | null = null;

  for (const contact of contacts) {
    const similarity = calculateCosineSimilarity(embedding, contact.faceEmbedding);
    if (similarity >= threshold) {
      if (!bestMatch || similarity > bestMatch.similarity) {
        bestMatch = { contact, similarity };
      }
    }
  }

  return bestMatch;
}

/**
 * Calculate cosine similarity between two embeddings.
 */
function calculateCosineSimilarity(embed1: Float32Array, embed2: Float32Array): number {
  if (embed1.length !== embed2.length) {
    return 0;
  }

  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;

  for (let i = 0; i < embed1.length; i++) {
    dotProduct += embed1[i] * embed2[i];
    norm1 += embed1[i] * embed1[i];
    norm2 += embed2[i] * embed2[i];
  }

  const denominator = Math.sqrt(norm1) * Math.sqrt(norm2);
  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
}

