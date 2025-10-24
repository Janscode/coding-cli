import React, { useEffect, useState } from 'react';
import { conversationManager } from '../conversationManager.js';
import { Box, Text } from 'ink';
import TextInput from 'ink-text-input';

export default function PromptInput() {
    const [waitingForPrompt, setWaitingForPrompt] = useState(false);
    const [pendingPrompt, setPendingPrompt] = useState('');
    const [isProcessing, setIsProcessing] = useState(false); // New state to track processing

    useEffect(function subscribeToConversation() {
        const unsubscribe = conversationManager.subscribeToWaitingForPrompt(setWaitingForPrompt);
        return () => {
            unsubscribe();
        };
    });

    const handleSubmit = () => {
        setIsProcessing(true); // Set processing to true when submitting
        conversationManager.sendMessage(pendingPrompt).then(() => {
            setIsProcessing(false); // Reset processing after response
        });
    };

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
                        <Text color=green>How can I help you? - </Text>
                        <TextInput
                            showCursor
                            value={pendingPrompt}
                            onChange={setPendingPrompt}
                            onSubmit={handleSubmit} // Use handleSubmit for submission
                            placeholder=Start typing a prompt ...
                            disabled={isProcessing} // Disable input while processing
                        />
                    </Box>
                </>
            )}
        </Box>
    );
}
