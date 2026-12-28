// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {summaryCacheKey,type SummaryCache,type OpenSummarySession} from './release-summary';

type LocalModel={releaseSummary?:(notes:string,language:string)=>Promise<string|null>};
export const summaryCache:SummaryCache={
  read:()=>AsyncStorage.getItem(summaryCacheKey),
  write:value=>AsyncStorage.setItem(summaryCacheKey,value),
};

export const openSummarySession:OpenSummarySession=async()=>{
  const engine=requireOptionalNativeModule<LocalModel>('XIDFileDrop');
  if(!engine?.releaseSummary)return null;
  // Native calls own and release their context before resolving. Cancellation
  // stops the remaining batches even when the OS finishes an in-flight call.
  return {generate:(notes,language)=>engine.releaseSummary!(notes,language),close(){}};
};
