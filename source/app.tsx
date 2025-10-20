import React, {useState} from 'react';
import {Box} from 'ink';
import PromptInput from './components/PromptInput.js';
import {PermissionModal} from './components/PermissionModal.js';
import ChatHistory from './components/ChatHistory.js';

type Props = {
	key: string | undefined;
};

export default function App({}: Props) {
	useState(function stayAwake() {
		setInterval(() => {}, 10000);
	});

	return (
		<Box flexDirection="column">
			{/* <Box flexDirection="column">
				{allChats.map((chat, idx) => (
					<Box key={idx}>
						<Text>{chat.content}</Text>
						<Newline />
					</Box>
				))}
			</Box> */}
			<ChatHistory />
			<PermissionModal />
			<PromptInput />
		</Box>
	);
}
