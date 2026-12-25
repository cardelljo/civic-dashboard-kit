'use client';

import { createContext, useContext, type ReactNode } from 'react';

export type ShareCreditValue = {
  /**
   * Bold first line of a share image's footer: the dashboard and who hosts it,
   * e.g. "901 Education · Stand for Children Tennessee".
   */
  credit?: string;
  /**
   * Printed before the link on the footer's second line, e.g.
   * "Powered by Bluff City Tech".
   */
  poweredBy?: string;
};

const ShareCreditContext = createContext<ShareCreditValue>({});

/** The credit in effect for share images rendered below this point. */
export function useShareCredit(): ShareCreditValue {
  return useContext(ShareCreditContext);
}

/**
 * Sets the credit printed on every share image under it, so a picture that
 * travels without its page still says whose dashboard it came from. Mount it
 * once in a dashboard's root layout, around the page and `ShareTargets`:
 *
 *   <ShareCredit credit="901 Education · Stand for Children Tennessee"
 *                poweredBy="Powered by Bluff City Tech">
 *     {children}
 *     <ShareTargets />
 *   </ShareCredit>
 *
 * Without it, images keep the old footer: the link alone.
 */
export default function ShareCredit({ credit, poweredBy, children }: ShareCreditValue & { children: ReactNode }) {
  return <ShareCreditContext.Provider value={{ credit, poweredBy }}>{children}</ShareCreditContext.Provider>;
}
