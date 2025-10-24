import React from 'react';
import {tool} from '@langchain/core/tools';
import {z} from 'zod';
import {ChatOpenAI} from '@langchain/openai';
import {createAgent, humanInTheLoopMiddleware} from 'langchain';
import {MemorySaver, Command} from '@langchain/langgraph';
import {
	HumanMessage,
	AIMessage,
	BaseMessage,
	ToolCall as LCToolCall,
} from '@langchain/core/messages';
import * as child_process from 'child_process';
import * as dotenv from 'dotenv';
dotenv.config();

// --- 1. Custom Chat Message Types (Simplified for UI) ---
export type UserMessage = {type: 'user'; content: string};
// LCToolCall is included here for completeness, though the core agent loop handles the structure internally
export type AgentMessage = {
	type: 'agent';
	content: string;
	toolCalls?: LCToolCall[];
};
// Note: We use ToolCallMessage sparingly/implicitly now, as LangGraph handles tool results
export type ToolCallMessage = {
	type: 'tool_call';
	content: string;
	toolCallId: string;
	toolName: string;
};

if (
	process.version.localeCompare('v20.0.0', undefined, {
		numeric: true,
		sensitivity: 'base',
	}) < 0
) {
	console.error(
		'FATAL: Node version is below v20.0.0. AbortSignal.any is unsupported.',
	);
	process.exit(1);
}

export type chatMessage = UserMessage | AgentMessage | ToolCallMessage;

const TOOL_NAME_CLI = 'run_cli_command';
// Define the schema for the tool's input using Zod
const runCliCommandSchema = z.object({
	command: z.string().describe('The command to be executed in the terminal.'),
});

// Implement the tool function wrapped by LangChain's `tool`
const runCliCommand = tool(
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

const availableTools = [runCliCommand];

// --- 3. The ConversationManager Class ---
export class ConversationManager {
	// --- State Properties ---
	subscriberId = 0;
	chatHistory: chatMessage[] = [];
	chatSubscribers: Record<string, React.Dispatch<chatMessage[]>> = {};

	waitingForPrompt = false;
	waitingForPromptSubscribers: Record<string, React.Dispatch<boolean>> = {};

	activePermissionRequest:
		| {request: string; reject: () => void; allow: () => void}
		| undefined;
	activePermissionRequestSubscribers: Record<
		string,
		React.Dispatch<string | undefined>
	> = {};

	// --- LangGraph Properties ---
	private threadId: string;
	private agent: ReturnType<typeof createAgent>;

	constructor() {
		// 1. Initialize Thread ID and Checkpointer
		this.threadId = `thread_${Date.now()}`;
		const checkpointer = new MemorySaver();

		// 2. Define the HITL Middleware Policy
		const hitlMiddleware = humanInTheLoopMiddleware({
			interruptOn: {
				// Ensure the custom tool requires approval
				[TOOL_NAME_CLI]: true,
			},
			descriptionPrefix: 'User permission required',
		});

		// 3. Initialize the LangGraph Agent
		this.agent = createAgent({
			model: new ChatOpenAI({
				model: 'gpt-4o-mini',
				temperature: 0,
			}),
			tools: availableTools,
			systemPrompt:
				'You are a helpful coding and software development assistant. You are a cracked 10x developer who can accomplish any task in the universe with a couple of bash commands. You only ever use commands that terminate, you never start commands in interactive mode.',
			middleware: [hitlMiddleware] as const,
			checkpointer: checkpointer,
		});

		this.waitingForPrompt = true;
		this.notifyWaitingForPromptSubscribers();
	}

	// --- State Notifiers ---
	private notifyChatSubscribers() {
		Object.values(this.chatSubscribers).forEach(onChange =>
			onChange(this.chatHistory),
		);
	}

	private notifyWaitingForPromptSubscribers() {
		Object.values(this.waitingForPromptSubscribers).forEach(onChange =>
			onChange(this.waitingForPrompt),
		);
	}

	private notifyActivePermissionRequestSubscribers() {
		Object.values(this.activePermissionRequestSubscribers).forEach(onChange =>
			onChange(this.activePermissionRequest?.request),
		);
	}

	// --- Permission Handlers (Now just wrappers for the agent resume logic) ---
	approveActivePermissionsRequest() {
		this.activePermissionRequest?.allow();
	}

	denyActivePermissionsRequest() {
		this.activePermissionRequest?.reject();
	}

	// --- Agent Execution Logic ---
	private async resumeAgent(command: Command) {
		// Clear the active request state
		this.activePermissionRequest = undefined;
		this.notifyActivePermissionRequestSubscribers();

		// Resume the agent with the Command object
		await this.executeAgent(command);
	}

	// --- Inside ConversationManager Class ---

	// Helper to determine the input structure (remains correct)
	private getInput(message: BaseMessage | Command) {
		if (message instanceof Command) {
			return message;
		} else {
			return {messages: [message]};
		}
	}

	private async executeAgent(message: BaseMessage | Command) {
		const config = {configurable: {thread_id: this.threadId}};

		try {
			const input = this.getInput(message);
			const result = await this.agent.invoke(input, config);

			// Check for interrupts
			if (result.__interrupt__ && result.__interrupt__.length > 0) {
				// --- 1. INTERRUPT: Permission Required for Multiple Actions ---
				const userDecisions: {
					type: 'approve' | 'reject' | 'edit';
					feedback?: string;
				}[] = [];
				// Get the list of action requests from the first interrupt
				for (const interruptValue of result.__interrupt__.values()) {
					console.log('interruptValue', JSON.stringify(interruptValue));

					for (const actionRequest of (interruptValue.value as any)
						.actionRequests) {
						const {name, args} = actionRequest;
						// Pause and wait for permission for this single action
						const decision = await new Promise<'approve' | 'reject'>(
							resolve => {
								this.activePermissionRequest = {
									request: `Tool: ${name} Args: ${JSON.stringify(
										args,
									)}, ${JSON.stringify(actionRequest)}`,
									allow: () => {
										resolve('approve');
										this.activePermissionRequest = undefined;
										this.notifyActivePermissionRequestSubscribers();
									},
									reject: () => {
										resolve('reject'); // Resolve the promise with 'reject'
										this.activePermissionRequest = undefined;
										this.notifyActivePermissionRequestSubscribers();
									},
								};
								this.notifyActivePermissionRequestSubscribers();
							},
						);
						// Store the decision for the final Command.resume
						if (decision === 'approve') {
							userDecisions.push({type: 'approve'});
						} else {
							// When rejecting, provide feedback to the model for the next step
							userDecisions.push({
								type: 'reject',
								feedback: `User denied execution of command: ${name}. Please try a different approach.`,
							});
						}
					}
				}

				// Resume the agent with ALL collected decisions using the explicit Command constructor
				this.resumeAgent(
					new Command({
						resume: {
							decisions: userDecisions as {
								type: 'approve' | 'reject' | 'edit';
								feedback?: string;
							}[],
						},
					}),
				);
			} else {
				// --- 2. FINAL OUTPUT: Conversation Finished ---
				const finalMessage = result.messages?.at(-1) as AIMessage | undefined;

				if (finalMessage) {
					this.chatHistory = [
						...this.chatHistory,
						{type: 'agent', content: finalMessage.content.toString()},
					];
					this.notifyChatSubscribers();
				}
			}
		} catch (error) {
			// ... (Error handling remains the same)
			console.error('Agent execution error:', error);
			this.chatHistory = [
				...this.chatHistory,
				{
					type: 'agent',
					content: `An unexpected error occurred: ${
						error instanceof Error ? error.message : String(error)
					}`,
				},
			];
			this.notifyChatSubscribers();
		}
	}

	// --- Public Interaction Methods ---
	async sendMessage(message: string) {
		if (!this.waitingForPrompt) return;
		this.waitingForPrompt = false;
		this.notifyWaitingForPromptSubscribers();

		try {
			// Add user message to history (for UI)
			this.chatHistory = [
				...this.chatHistory,
				{type: 'user', content: message},
			];
			this.notifyChatSubscribers();

			// Start execution with the user message
			const lcMessage = new HumanMessage(message);
			await this.executeAgent(lcMessage);
		} finally {
			this.waitingForPrompt = true;
			this.notifyWaitingForPromptSubscribers();
		}
	}

	// --- Subscription Methods ---
	subscribeToChat(onChange: React.Dispatch<chatMessage[]>) {
		const subscriberId = (this.subscriberId++).toString();
		this.chatSubscribers[subscriberId] = onChange;
		onChange(this.chatHistory);
		return () => delete this.chatSubscribers[subscriberId];
	}

	subscribeToWaitingForPrompt(onChange: React.Dispatch<boolean>) {
		const subscriberId = (this.subscriberId++).toString();
		this.waitingForPromptSubscribers[subscriberId] = onChange;
		onChange(this.waitingForPrompt);
		return () => delete this.waitingForPromptSubscribers[subscriberId];
	}

	subscribeToActivePermissionRequest(
		onChange: React.Dispatch<string | undefined>,
	) {
		const subscriberId = (this.subscriberId++).toString();
		this.activePermissionRequestSubscribers[subscriberId] = onChange;
		onChange(this.activePermissionRequest?.request);
		return () => delete this.activePermissionRequestSubscribers[subscriberId];
	}
}

export const conversationManager = new ConversationManager();
