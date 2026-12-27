/* global addTests, sauce, assertEqual, assertEqualArray */

(function() {
    const ann = {id: 1, name: 'Ann', following: true};
    const bob = {id: 2, name: 'Bob', following: true};
    const stranger = {id: 3, name: 'Stranger', following: false};
    const self = {id: 99, name: 'Me', following: false};

    function rows({people}) {
        return people.map(x => [x.id, x.name, x.rides, x.runs, x.total].join());
    }

    addTests([
        function test_friends_sport_groups() {
            for (const x of ['Ride', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide',
                             'VirtualRide']) {
                assertEqual(sauce.friends.getSportGroup(x), 'rides');
            }
            for (const x of ['Run', 'TrailRun', 'VirtualRun']) {
                assertEqual(sauce.friends.getSportGroup(x), 'runs');
            }
            for (const x of ['Walk', 'Hike', 'Swim', 'Workout', undefined]) {
                assertEqual(sauce.friends.getSportGroup(x), undefined);
            }
        },
        function test_friends_count_and_sort() {
            const r = sauce.friends.countFriends([
                {id: 10, group: 'rides', athletes: [bob, ann]},
                {id: 11, group: 'runs', athletes: [bob]},
                {id: 12, group: 'runs', athletes: []},
                {id: 13, group: 'rides', athletes: [{id: 4, name: 'Aaron', following: true}]},
            ]);
            assertEqualArray(rows(r), ['2,Bob,1,1,2', '4,Aaron,1,0,1', '1,Ann,1,0,1']);
            assertEqual(r.withFriends, 3);
        },
        function test_friends_duplicate_listing_counts_once() {
            const r = sauce.friends.countFriends([{id: 10, group: 'rides', athletes: [ann, {...ann}]}]);
            assertEqualArray(rows(r), ['1,Ann,1,0,1']);
        },
        function test_friends_same_name_stays_separate() {
            const r = sauce.friends.countFriends([
                {id: 10, group: 'rides', athletes: [ann, {...ann, id: 5}]},
            ]);
            assertEqual(r.people.length, 2);
        },
        function test_friends_following_only() {
            const activities = [
                {id: 10, group: 'rides', athletes: [stranger, self]},
                {id: 11, group: 'rides', athletes: [ann, stranger]},
                {id: 12, group: 'rides', athletes: [self]},
            ];
            const following = sauce.friends.countFriends(activities, {selfId: 99});
            assertEqualArray(rows(following), ['1,Ann,1,0,1']);
            assertEqual(following.withFriends, 1);
            const all = sauce.friends.countFriends(activities, {selfId: 99, followingOnly: false});
            assertEqualArray(rows(all), ['3,Stranger,2,0,2', '1,Ann,1,0,1']);
            assertEqual(all.withFriends, 2);
        },
        function test_friends_manual_entries() {
            const r = sauce.friends.countFriends([
                {id: 10, group: 'rides', athletes: []},
                {id: 11, group: 'runs', athletes: [ann]},
            ], {manual: {
                10: ['Ann', 'Zoe', 'Zoe'],  // Ann merges with the listed athlete, Zoe is only known by name
                11: ['Ann'],  // Already listed
                777: ['Bob'],  // Not one of the activities
            }});
            assertEqualArray(rows(r), ['1,Ann,1,1,2', ',Zoe,1,0,1']);
            assertEqual(r.withFriends, 2);
        },
    ]);
})();
