import React, { createContext, useContext } from 'react';
import { GeminiConfig } from '../types';

export interface GeminiContextValue {
  geminiApiKey: string;
  geminiConfig: GeminiConfig;
  isOnline: boolean;
  saveGeminiApiKey: (rawKey: string) => Promise<void>;
  updateGeminiConfig: (patch: Partial<GeminiConfig>) => void;
  retryPendingCommands: () => void;
}

const defaultValue: GeminiContextValue = {
  geminiApiKey: '',
  geminiConfig: {
    apiKey: '',
    cachedModels: [],
    cooldowns: {},
  },
  isOnline: true,
  saveGeminiApiKey: async () => {},
  updateGeminiConfig: () => {},
  retryPendingCommands: () => {},
};

export const GeminiContext = createContext<GeminiContextValue>(defaultValue);

export function useGemini(): GeminiContextValue {
  return useContext(GeminiContext);
}

export const GeminiProvider: React.FC<{
  value: GeminiContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => {
  return <GeminiContext.Provider value={value}>{children}</GeminiContext.Provider>;
};
