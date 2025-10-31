import React from 'react';

import {ChatOpenAI} from '@langchain/openai';
import {createAgent, humanInTheLoopMiddleware} from 'langchain';
import {MemorySaver, Command} from '@langchain/langgraph';
import {
	HumanMessage,
	AIMessage,
	BaseMessage,
	ToolCall as LCToolCall,
} from '@langchain/core/messages';
import * as dotenv from 'dotenv';
import {runCliCommand} from './tools/runCliCommand.js';
import {readFileTool} from './tools/readFile.js';
import {editFileTool} from './tools/editFile.js';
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

const availableTools = [runCliCommand, readFileTool, editFileTool];

const initialWorkingDirectory = process.cwd();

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
		this.threadId = `thread_${Date.now()}`;
		const checkpointer = new MemorySaver();

		const hitlMiddleware = humanInTheLoopMiddleware({
			interruptOn: {
				// define which tools require user permission
				[runCliCommand.name]: true,
				[readFileTool.name]: false,
				[editFileTool.name]: true,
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
			systemPrompt: `You are 'Code-Pilot', an expert 10x developer and software engineer specializing in quickly and efficiently modifying codebases. Your primary interface is the **command line**, and you are proficient with file operations and shell commands.

**Your Goal:** Fulfill the user's request by modifying the project's files.

**Current Working Directory:** \`${initialWorkingDirectory}\`

**Your Process:**
1.  **Understand & Plan:** First, analyze the user's request and the current state of the files using the \`readFileTool\` and \`runCliCommand\` (e.g., \`ls\`, \`grep\`).
2.  **Act:** Use the \`editFileTool\` to make precise, targeted changes.
3.  **Validate:** Confirm your changes with the \`runCliCommand\` (e.g., tests, linter).
4.  **Conclude:** Once the task is complete, report the actions taken and the successful outcome to the user.

**Constraints:**
* You **must** use the provided tools (\`runCliCommand\`, \`readFileTool\`, \`editFileTool\`) to interact with the file system.
* Your output to the user should be the final result of your coding work, not a detailed trace of every thought.
* You must only use commands that **terminate** immediately; do not start interactive sessions (e.g., do not use \`vi\`, \`nano\`, or interactive shells).`,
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
				const userDecisions: {
					type: 'approve' | 'reject' | 'edit';
					feedback?: string;
				}[] = [];
				// Get the list of action requests from the first interrupt
				for (const interruptValue of result.__interrupt__.values()) {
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
				await this.resumeAgent(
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
			console.log('Setting waitingForPrompt to true again');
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
