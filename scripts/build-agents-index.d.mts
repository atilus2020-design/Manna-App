export interface AgentIndexEntry {
  name: string;
  description: string;
  model: string;
  tools: string[];
  personality: string;
  file: string;
  systemPrompt: string;
}
export function parseAgentFile(text: string): { meta: Record<string, string>; body: string } | null;
export function buildIndex(dir: string): AgentIndexEntry[];
