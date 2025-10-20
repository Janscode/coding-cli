function ChatHistory() {
	const [history, setHistory] = useState(conversationManager.chatHistory);

	useEffect(() => {
		const unsubscribe = conversationManager.subscribeToChat(setHistory);
		return () => unsubscribe();
	}, []);

	const renderMessage = (msg: chatMessage, index: number) => {
		let backgroundColor;
		let textColor;
		let prefix;
		let alignment;

		switch (msg.type) {
			case 'user':
				// Grey Bubble: Aligned right, grey background, black text
				backgroundColor = 'gray';
				textColor = 'black';
				prefix = 'YOU:';
				alignment = 'flex-end'; // Align to the right
				break;
			case 'agent':
			case 'tool_call':
			default:
				// Blue Bubble: Aligned left, blue background, white text
				backgroundColor = 'blue';
				textColor = 'white';
				prefix = msg.type === 'agent' ? 'AGENT:' : 'TOOL:';
				alignment = 'flex-start'; // Align to the left
				break;
		}

		return (
			<Box
				key={index}
				flexDirection="column"
				marginBottom={1}
				// Sets the bubble to float left or right
				alignSelf={alignment}
				// Optional: Limit bubble width for better readability
				width="75%"
			>
				<Box
					// The bubble container
					backgroundColor={backgroundColor}
					paddingX={2}
					paddingY={1}
					borderRadius="round" // Gives the bubble a rounded look
				>
					<Text color={textColor}>
						<Text bold>{prefix}</Text> {msg.content}
					</Text>
				</Box>
			</Box>
		);
	};

	return (
		<Box
			flexDirection="column"
			marginBottom={1}
			height={10}
			borderStyle={'single'}
			borderColor={'gray'}
		>
			<Text bold underline color="white" paddingLeft={1}>
				Conversation Log
			</Text>
			<Box flexDirection="column" overflow="scroll">
				{history.map(renderMessage)}
			</Box>
		</Box>
	);
}
