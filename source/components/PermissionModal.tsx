import React, { useCallback, useEffect, useState } from 'react';
import { conversationManager } from '../conversationManager.js';
import { Box, Text, useInput } from 'ink';

export function PermissionModal() {
    const [activeRequest, setActiveRequest] = useState(
        conversationManager.activePermissionRequest?.request,
    );

    useEffect(function connectToConversation() {
        const unsubscribe =
            conversationManager.subscribeToActivePermissionRequest(setActiveRequest);
        return () => {
            unsubscribe();
        };
    }, []);

    const handleApprove = useCallback(() => {
        conversationManager.approveActivePermissionsRequest();
    }, []);

    const handleDeny = useCallback(() => {
        conversationManager.denyActivePermissionsRequest();
    }, []);

    useInput((input, key) => {
        if (!activeRequest) {
            return;
        }

        if (input === 'a' || key.return) {
            handleApprove();
        } else if (input === 'd' || key.escape) {
            handleDeny();
        }
    });

    if (!activeRequest) {
        return null;
    }

    return (
        <Box
            flexDirection=column
            borderColor={'red'}
            borderStyle={'round'}
            paddingX={2}
            paddingY={1}
            marginBottom={1}
            width={'100%'}
        >
            <Text bold color=red>
                \ud83d\udea8 ACTION REQUIRED
            </Text>
            <Box marginTop={1}>
                <Text color=white>The agent requests permission to </Text>
                <Text bold color=yellow>
                    {activeRequest}
                </Text>
                <Text color=white>.</Text>
            </Box>
            <Box marginTop={1} marginLeft={1}>
                <Text>
                    Press{' '}
                    <Text bold color=green>A</Text>{' '}
                    to Approve (or Enter) or{' '}
                    <Text bold color=red>D</Text>{' '}
                    to Deny (or Escape).
                </Text>
            </Box>
        </Box>
    );
}
