import {tool} from 'langchain';
import * as z from 'zod';
// Node.js file system imports for reading the file content
import * as fs from 'fs/promises';
import * as path from 'path';

const TOOL_NAME_READ_FILE = 'read_file';

/**
 * Defines the schema for the read_file tool's input.
 */
const readFileSchema = z.object({
	absolute_path: z
		.string()
		.describe('The absolute path to the file to be read.'),
	offset: z
		.number()
		.int()
		.optional()
		.describe(
			'Optional: The 1-based starting line number for reading (e.g., 1 for the first line). Defaults to 1 if not provided.',
		),
	limit: z
		.number()
		.int()
		.optional()
		.describe(
			'Optional: The maximum number of lines to read starting from the offset.',
		),
});

/**
 * Reads a file, respecting a maximum size for full reads and providing chunked output
 * with line number metadata when ranges are used or the file is large.
 */
export const readFileTool = tool(
	async ({absolute_path, offset, limit}: z.infer<typeof readFileSchema>) => {
		console.log(
			`readFileTool called with path: ${absolute_path}, offset: ${offset}, limit: ${limit}`,
		);
		// Use a safe maximum for full reads to prevent excessive context output.
		const MAX_LINES_FOR_FULL_READ = 1000;

		try {
			// Check if the path is actually absolute
			if (!path.isAbsolute(absolute_path)) {
				return `Error: Path must be absolute. Received relative path: ${absolute_path}`;
			}

			// 1. Read the entire file content
			const content = await fs.readFile(absolute_path, 'utf-8');

			// Split by lines, handling both CRLF and LF line endings
			let lines = content.split(/\r?\n/);
			const totalLines = lines.length;

			// 2. Check for the hard limit (1000 lines) if no range is specified
			const isFullReadAttempt = offset === undefined && limit === undefined;
			if (totalLines > MAX_LINES_FOR_FULL_READ && isFullReadAttempt) {
				return `File too large: ${absolute_path} has ${totalLines} lines. The maximum file size for a full, unchunked read is ${MAX_LINES_FOR_FULL_READ} lines. Please use the 'offset' and 'limit' arguments to read specific ranges.`;
			}

			// 3. Determine the 1-based start line number and convert to 0-based index
			const startLineNumber = offset !== undefined ? Math.max(1, offset) : 1;
			const startIndex = startLineNumber - 1; // 0-based index

			if (startIndex >= totalLines) {
				return `Error: Offset ${startLineNumber} is beyond the end of the file which has ${totalLines} lines.`;
			}

			// 4. Determine how many lines to read
			let linesToRead = totalLines - startIndex;
			if (limit !== undefined) {
				linesToRead = Math.min(limit, linesToRead);
			}

			// 5. Calculate the end index (exclusive)
			const endIndex = startIndex + linesToRead;

			// 6. Slice the lines array
			const readLines = lines.slice(startIndex, endIndex);

			// 7. Calculate metadata
			const linesActuallyRead = readLines.length;
			const finalLineNumberRead = startIndex + linesActuallyRead; // 1-based
			const remainingLines = totalLines - finalLineNumberRead;

			// 8. Construct the output and footer (using // for comment style)
			const outputText = readLines.join('\n');

			// Determine the range string (1-based for the user)
			const rangeString = `lines ${startLineNumber} - ${finalLineNumberRead}`;

			let footer = `// ${rangeString}. Total lines: ${totalLines}`;

			// Add the remaining lines warning if applicable
			if (remainingLines > 0) {
				footer = `// <---- ${remainingLines} lines remaining >>>. ${rangeString}. Total lines: ${totalLines}`;
			}

			return outputText + '\n' + footer;
		} catch (error) {
			// Handle common file system errors
			if (error instanceof Error && 'code' in error) {
				const fsError = error as {code: string; message: string};
				if (fsError.code === 'ENOENT') {
					return `Error: File not found at path: ${absolute_path}`;
				}
				if (fsError.code === 'EACCES') {
					return `Error: Permission denied when reading file at: ${absolute_path}`;
				}
			}
			return `File reading failed for path: ${absolute_path}. Error: ${
				error instanceof Error ? error.message : 'Unknown error'
			}`;
		}
	},
	{
		name: TOOL_NAME_READ_FILE,
		description:
			'Reads the content of a file located at an absolute path. Arguments include a required "absolute_path" and optional "offset" (1-based starting line) and "limit" (max lines to read). For files larger than 1000 lines, or when using offset/limit, the output is chunked, and the last line includes range details and remaining lines.',
		schema: readFileSchema,
	},
);
