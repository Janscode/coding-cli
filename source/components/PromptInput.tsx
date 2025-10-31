import React, {useEffect, useState} from 'react';
import {conversationManager} from '../conversationManager.js';
import {Box, Text} from 'ink';
import TextInput from 'ink-text-input';

export default function PromptInput() {
	const [waitingForPrompt, setWaitingForPrompt] = useState(false);
	const [pendingPrompt, setPendingPrompt] = useState('');
	useEffect(function subscribeToConversation() {
		const unsubscribe =
			conversationManager.subscribeToWaitingForPrompt(setWaitingForPrompt);
		return () => {
			unsubscribe();
		};
	});

	return (
		<Box>
			{waitingForPrompt && (
				<>
					<Box
						borderColor={'green'}
						borderStyle={'single'}
						width={'100%'}
						height={7}
					>
						<Text color="green">How can I help you? - </Text>
						<TextInput
							showCursor
							value={pendingPrompt}
							onChange={setPendingPrompt}
							onSubmit={() => {
								conversationManager.sendMessage(pendingPrompt);
								setPendingPrompt('');
							}}
							placeholder="Start typing a prompt ..."
						/>
					</Box>
				</>
			)}
		</Box>
	);
}
