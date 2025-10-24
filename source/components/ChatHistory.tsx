import React, { useEffect, useState } from 'react';
import { chatMessage, conversationManager } from '../conversationManager.js';
import { Box, Newline, Text } from 'ink';

export default function ChatHistory() {
    const [history, setHistory] = useState(conversationManager.chatHistory);

    useEffect(function subscribeToChat() {
        const unsubscribe = conversationManager.subscribeToChat(setHistory);
        return () => {
            unsubscribe();
        };
    }, []);

    const renderMessage = (msg: chatMessage, index: number) => {
        let backgroundColor;
        let textColor;
        let prefix;
        let alignment;

        switch (msg.type) {
            case 'user':
                backgroundColor = 'gray';
                textColor = 'black';
                prefix = 'YOU:';
                alignment = 'flex-start' as const;
                break;
            case 'agent':
            case 'tool_call':
            default: 
                backgroundColor = 'blue';
                textColor = 'white';
                prefix = msg.type === 'agent' ? 'AGENT:' : 'TOOL:';
                alignment = 'flex-end' as const;
                break;
        }

        return (
            <Box
                key={index}
                flexDirection=column
                marginBottom={1}
                width=75%
                alignSelf={alignment}
            >
                <Box
                    paddingX={2}
                    paddingY={1}
                    alignSelf={alignment}
                >
                    <Text color={textColor}>
                        <Text backgroundColor={backgroundColor} bold>
                            {prefix}
                        </Text>
                        <Text backgroundColor={backgroundColor}>{msg.content}</Text>
                        {alignment === 'flex-start' && (
                            <>
                                <Newline />
                                <Text backgroundColor={backgroundColor}> </Text>
                            <>
                        )}
                    </Text>
                </Box>
            </Box>
        );
    };

    return (
        <Box
            flexDirection=column
            marginBottom={1}
            borderStyle={'single'}
            borderColor={'gray'}
        >
            <Text bold underline color=white>
                Conversation Log
            </Text>
            <Box flexDirection=column>{history.map(renderMessage)}</Box>
        </Box>
    );
}
