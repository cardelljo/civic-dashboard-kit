export interface CopyRule { name: string; re: RegExp }
export interface CopyProblem { rule: string; match: string; line: string }
export const RULES: CopyRule[];
export function visibleText(html: string): string;
export function findProblems(text: string, rules?: CopyRule[]): CopyProblem[];
export function checkDir(dir: string, rules?: CopyRule[]): (CopyProblem & { file: string })[];
