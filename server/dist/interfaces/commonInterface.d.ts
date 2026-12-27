export interface State {
    id: number;
    name: string;
}
export interface City {
    id: number;
    city: string;
    state_id: number;
}
export interface StateCitiesResponse {
    states: State[];
    cities: City[];
}
export interface CourseOption {
    id: string;
    code: string;
    name: string;
}
export interface BatchOption {
    id: string;
    code: string;
    name: string;
}
//# sourceMappingURL=commonInterface.d.ts.map