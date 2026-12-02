// GET /trips
// USES IMPORTED VALIDATION: requireAuthenticatedUser (SETS req.authUserId FROM SESSION AND RETURNS 401 IF NO SESSION)
const getTrips = async (req, res) => {
  try {
    const userObjectId = new ObjectId(req.authUserId);

    // Return only trips where the authenticated user is the organizer or a listed member
    const trips = await getDb()
      .collection('trips')
      .find({
        $or: [
          { organizerId: userObjectId },
          { organizerId: req.authUserId },
          { memberIds: userObjectId },
          { memberIds: req.authUserId }
        ]
      })
      .sort({ startDate: 1 })
      .toArray();

    return res.status(200).json(trips);
  } catch (error) {
    return res.status(errorStatus(error)).json({ error: error.message });
  }
};