import type { RoutePlan } from '../../frontend/src/routeView.ts';
export type Coordinate = {
    lat: number;
    lng: number;
};
type Position = [number, number];
export type Geometry = {
    type: 'LineString';
    coordinates: Position[];
} | {
    type: 'MultiLineString';
    coordinates: Position[][];
};
export declare function distanceToRoute(point: Coordinate, geometry: Geometry | null): number | null;
export type Deviation = {
    phase: 'ON_ROUTE' | 'SUSPECT' | 'OFF_ROUTE';
    count: number;
    seenAt: number | null;
    acceptedAt: number | null;
    uncertain: boolean;
};
export declare const initialDeviation: Deviation;
export declare function measure(state: Deviation, distance: number | null, accuracy: number, time: number, now: number): Deviation;
export declare function metersBetween(a: Coordinate, b: Coordinate): number;
type Assessment = {
    distance: number | null;
    detail: 'origin' | 'walkGap' | 'transitGap' | null;
};
export declare function assessPosition(point: Coordinate, plan: RoutePlan, accuracy: number): Assessment;
export declare function distanceToPlan(point: Coordinate, plan: RoutePlan, accuracy: number): number | null;
export {};
