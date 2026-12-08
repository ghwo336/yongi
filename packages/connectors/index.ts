// @yongi/connectors: 연결 계약과 목 서비스. 서버 connectors 모듈이 레지스트리에 한 줄씩 등록한다.
export * from "./core";
export { orderMock } from "./order-mock";
export { reservationMock } from "./reservation-mock";
export { subscriptionMock } from "./subscription-mock";
export { createTransportTimetable, fixtureTimetableSource, transportTimetable, unconfiguredTimetableSource } from "./transport-timetable";
export type { TimetableSource, TrainRow } from "./transport-timetable";
export { transportMock } from "./transport-mock";
export { CALENDAR_WRITE_SCOPE, createGoogleCalendar, createGoogleCalendarFetcher, createGoogleCalendarWriter, eventIdForWrite, googleCalendar, googleCalendarLive, googleCalendarWriter } from "./google-calendar";
export type { CalendarEventDraft, GoogleCalendarConfig, InsertOutcome } from "./google-calendar";
