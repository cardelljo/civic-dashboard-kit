/**
 * The TypeScript half of civic-dashboard-kit: the canonical `DataStatus` union,
 * the provenance UI that renders it, and the shared Civic Storyboard Engine.
 *
 * Scope follows docs/ARCHITECTURE.md §7 and docs/CIVIC_ENGAGEMENT_SUITE.md.
 * Nothing exported here fetches anything. Every component takes already-imported
 * JSON or config as props, maintaining static export compatibility.
 */

export { type DataStatus, resolveStatus } from './types';

export { default as SampleBadge } from './SampleBadge';
export { default as DataStatusPanel } from './DataStatusPanel';
export type { DataSource } from './DataStatusPanel';

export { default as SourceLine } from './SourceLine';
export type { SourceLineProps } from './SourceLine';
export { default as GeographyTag } from './GeographyTag';
export type { GeographyLevel, GeographyTagProps, JurisdictionConfig } from './GeographyTag';
export { decimalYear, termMarkers } from './officeTerms';
export type { OfficeTerm, OfficeholderSeries, OfficeholderConfig, TermMarker, TermMarkerOptions } from './officeTerms';

// Civic Storyboard & Scrollytelling Suite
export { default as StoryboardPresenter } from './storyboard/StoryboardPresenter';
export type { StoryboardPresenterProps } from './storyboard/StoryboardPresenter';

export { default as StoryboardModal } from './storyboard/StoryboardModal';
export type { StoryboardModalProps } from './storyboard/StoryboardModal';

export * from './storyboard/types';
export * from './storyboard';

// Sharing: a link straight to one block, and a picture of it.
export { default as ShareButton } from './share/ShareButton';
export type { ShareButtonProps } from './share/ShareButton';
export { default as ShareHashScroller } from './share/ShareHashScroller';
export type { ShareHashScrollerProps } from './share/ShareHashScroller';
export { default as ShareCredit, useShareCredit } from './share/ShareCredit';
export type { ShareCreditValue } from './share/ShareCredit';
export { renderShareImage } from './share/shareImage';
export type { ShareImageOptions } from './share/shareImage';
export { blockUrl, imageFileName, linkLine, wrapText, CAPTURE_ATTR, IGNORE_ATTR } from './share/shareUtils';
export { default as ShareTargets, slugify } from './share/ShareTargets';
export type { ShareTargetsProps } from './share/ShareTargets';

// Feedback: a "help build this" band with a form that posts to a webhook.
export { default as FeedbackBand } from './feedback/FeedbackBand';
export type { FeedbackBandProps } from './feedback/FeedbackBand';
export {
  FEEDBACK_KINDS,
  FEEDBACK_SOURCES,
  feedbackBody,
  validateFeedback,
} from './feedback/feedbackUtils';
export type { FeedbackInput, FeedbackKind } from './feedback/feedbackUtils';
