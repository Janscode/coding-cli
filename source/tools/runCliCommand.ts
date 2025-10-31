import {tool} from 'langchain';
import z from 'zod';
import * as child_process from 'child_process';

const TOOL_NAME_CLI = 'run_cli_command';
// Define the schema for the tool's input using Zod
const runCliCommandSchema = z.object({
	command: z.string().describe('The command to be executed in the terminal.'),
});

export const runCliCommand = tool(
	async ({command}: z.infer<typeof runCliCommandSchema>) => {
		return new Promise<string>(resolve => {
			child_process.exec(command, {timeout: 5000}, (error, stdout, stderr) => {
				if (error) {
					resolve(
						`Command execution failed. Command: ${command.slice(
							0,
							180,
						)}. Error: ${error.message}. Stderr: ${stderr}`,
					);
				} else {
					resolve(stdout.trim());
				}
			});
		});
	},
	{
		name: TOOL_NAME_CLI,
		description:
			'Runs a command line interface (CLI) command on the system and returns the output. Use this for file system operations, installing packages, or running scripts.',
		schema: runCliCommandSchema,
	},
);