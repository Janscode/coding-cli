import React from 'react';

export type UserMessage = {type: 'user'; content: string};
export type AgentMessage = {type: 'agent'; content: string};
export type ToolCall = {type: 'tool_call'; content: string};

export type chatMessage = UserMessage | AgentMessage | ToolCall;

const MAX_MODEL_LOOP = 10;

export class ConversationManager {
	constructor() {
		this.waitingForPrompt = true;
		this.notifyWaitingForPromptSubscribers();
	}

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

	approveActivePermissionsRequest() {
		this.activePermissionRequest?.allow();
		this.activePermissionRequest = undefined;
		this.notifyActivePermissionRequestSubscribers();
	}

	denyActivePermissionsRequest() {
		this.activePermissionRequest?.reject();
		this.activePermissionRequest = undefined;
		this.notifyActivePermissionRequestSubscribers();
	}

	private async attemptToUseTool(toolCall: {type: string; args: {}}) {
		try {
			const permissionPromise = new Promise<void>((allow, reject) => {
				this.activePermissionRequest = {
					request: `use tool: ${toolCall.type}`,
					allow,
					reject: () => reject('User denied permissions.'),
				};
				this.notifyActivePermissionRequestSubscribers();
			});
			await permissionPromise;
			return 'Successful tool call result';
		} catch (e) {
			if (e instanceof Error) return e.message;
			return 'Unknown tool call failure';
		}
	}

	private async runModel(depth = 0) {
		if (depth > MAX_MODEL_LOOP) return;
		const response = {tool_calls: [{type: 'test', args: {}}]};
		// add response to chat history
		this.chatHistory = [
			...this.chatHistory,
			{type: 'agent', content: 'example response'},
		];
		this.notifyChatSubscribers();
		if (response.tool_calls) {
			for (const toolCall of response.tool_calls) {
				const toolCallResult = await this.attemptToUseTool(toolCall);
				this.chatHistory = [
					...this.chatHistory,
					{type: 'tool_call', content: toolCallResult},
				];
				this.notifyChatSubscribers();
				// todo: add tool call result to message history
			}
			await this.runModel(depth + 1);
		}
	}

	async sendMessage(message: string) {
		if (!this.waitingForPrompt) return;
		this.waitingForPrompt = false;
		this.notifyWaitingForPromptSubscribers();
		try {
			this.chatHistory = [
				...this.chatHistory,
				{
					type: 'user',
					content: message,
				},
			];
			this.notifyChatSubscribers();
			await this.runModel();
			// todo: kick off interaction with agent
		} finally {
			this.waitingForPrompt = true;
			this.notifyWaitingForPromptSubscribers();
		}
	}

	subscribeToChat(onChange: React.Dispatch<chatMessage[]>) {
		const subscriberId = this.subscriberId++;
		this.chatSubscribers[subscriberId] = onChange;
		onChange(this.chatHistory);
		return () => delete this.chatSubscribers[subscriberId];
	}

	subscribeToWaitingForPrompt(onChange: React.Dispatch<boolean>) {
		const subscriberId = this.subscriberId++;
		this.waitingForPromptSubscribers[subscriberId] = onChange;
		onChange(this.waitingForPrompt);
		return () => delete this.chatSubscribers[subscriberId];
	}

	subscribeToActivePermissionRequest(
		onChange: React.Dispatch<string | undefined>,
	) {
		const subscriberId = this.subscriberId++;
		this.activePermissionRequestSubscribers[subscriberId] = onChange;
		onChange(this.activePermissionRequest?.request);
		return () => delete this.activePermissionRequestSubscribers[subscriberId];
	}

	private notifyChatSubscribers() {
		Object.values(this.chatSubscribers).map(onChange =>
			onChange(this.chatHistory),
		);
	}

	private notifyWaitingForPromptSubscribers() {
		Object.values(this.waitingForPromptSubscribers).map(onChange =>
			onChange(this.waitingForPrompt),
		);
	}

	private notifyActivePermissionRequestSubscribers() {
		Object.values(this.activePermissionRequestSubscribers).map(onChange =>
			onChange(this.activePermissionRequest?.request),
		);
	}
}

export const conversationManager = new ConversationManager();
