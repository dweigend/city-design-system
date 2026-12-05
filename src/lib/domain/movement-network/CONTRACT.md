# Movement network

An undirected graph indexes caller-addressed nodes and edges in meters with Z up.
Every link has a finite positive traversal cost. Centerline lengths and climb include via points.
Lane metadata, points and supports belong to the detached snapshot.
The least-cost route keeps the first discovery ordered by settled cost, node ID and edge ID.
The example walks one lane and climbs one stair.
An external stair run is one centerline in meters. Level pieces are landings, inclined pieces are flights with risers no higher than the configured maximum, and pieces at or below the ground stay undrawn. A flight takes the fewest risers for its rise and treads between the walkable minimum and maximum; a rise that needs shorter treads is rejected.
