import {tool} from 'langchain';
import * as z from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';

const TOOL_NAME_EDIT_FILE = 'edit_file';

/**
 * Defines the schema for the edit_file tool's input.
 */
const editFileSchema = z.object({
	absolute_path: z
		.string()
		.describe('The absolute path to the file to be edited.'),
	old_text: z
		.string()
		.describe(
			'The block of text or code to be found and replaced. Should be as exact as possible.',
		),
	new_text: z
		.string()
		.describe('The new text or code that will replace the old text.'),
});

/**
 * Utility function to check if a file exists.
 * @param filePath The absolute path to the file.
 * @returns true if the file exists, false otherwise.
 */
async function fileExists(filePath: string): Promise<boolean> {
	try {
		await fs.access(filePath);
		return true;
	} catch {
		return false;
	}
}

/**
 * Implements a robust find-and-replace operation on a file.
 * It attempts to find the *first* occurrence of `old_text` and replaces it with `new_text`.
 * It includes a simplified form of "tolerance" by checking for matches after normalizing whitespace,
 * although for safety, it prioritizes an exact match replacement.
 */
export const editFileTool = tool(
	async ({
		absolute_path,
		old_text,
		new_text,
	}: z.infer<typeof editFileSchema>) => {
		try {
			// 1. Basic path validation
			if (!path.isAbsolute(absolute_path)) {
				return `Error: Path must be absolute. Received relative path: ${absolute_path}`;
			}

			// 2. Check file existence
			if (!(await fileExists(absolute_path))) {
				return `Error: File not found at path: ${absolute_path}`;
			}

			// 3. Read the entire file content
			const content = await fs.readFile(absolute_path, 'utf-8');

			// Escape special regex characters in old_text for a literal match
			// The 's' flag allows '.' to match newlines, ensuring multiline blocks are matched.
			const escapedOldText = old_text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			const regex = new RegExp(escapedOldText, 's');

			let newContent = '';
			let matchCount = 0;

			// Find the first occurrence and replace it.
			newContent = content.replace(regex, (match, _offset, _string) => {
				if (matchCount === 0) {
					matchCount++;
					return new_text;
				}
				// If matchCount is > 0, return the original match to ensure only the first is replaced.
				return match;
			});

			// 4. Handle non-match, including simplified "partial match" check for guidance
			if (matchCount === 0) {
				// Normalize whitespace in both the file content and the old text (collapse all sequences
				// of whitespace, including newlines, tabs, and spaces, into a single space).
				const normalizedContent = content.replace(/\s+/g, ' ').trim();
				const normalizedOldText = old_text.replace(/\s+/g, ' ').trim();

				if (normalizedContent.includes(normalizedOldText)) {
					// This suggests a match *did* exist, but indentation or line breaks prevented the
					// exact regex from finding it. This is the "partial code matching" tolerance guidance.
					return `Error: An approximate match for the old text was found (ignoring whitespace differences), but the exact literal block was not. To ensure safety, the edit was blocked. Please refine your 'old_text' argument to match the code block's current line breaks and indentation exactly.`;
				}

				// No match at all.
				return `Error: The old text was not found in the file, even after normalizing whitespace. No changes were made.`;
			}

			// 5. Write the modified content back to the file
			await fs.writeFile(absolute_path, newContent, 'utf-8');

			// 6. Success return
			// We can calculate the lines affected by counting newlines in the old_text.
			const linesAffected = old_text.split(/\r?\n/).length;

			return `Successfully edited file: ${absolute_path}. The first occurrence of a code block spanning approximately ${linesAffected} lines was replaced.`;
		} catch (error) {
			// Handle any other unexpected file system errors
			return `File editing failed for path: ${absolute_path}. Error: ${
				error instanceof Error ? error.message : 'Unknown error'
			}`;
		}
	},
	{
		name: TOOL_NAME_EDIT_FILE,
		description:
			'Edits a file by finding the first occurrence of "old_text" and replacing it with "new_text" at the given "absolute_path". It is tolerant of minor differences, but requires a close match for safety. It only replaces the first match found.',
		schema: editFileSchema,
	},
);
