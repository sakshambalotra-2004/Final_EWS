/**
 * seed-model.js
 * Run ONCE to insert the trained RF-LR model into MongoDB.
 *
 * Usage:  node seed-model.js
 *
 * This stores the Logistic Regression weights trained on 1000-student
 * RF predictions (93.9% accuracy) so the ML API can load them at startup.
 */

require('dotenv').config();
const mongoose = require('mongoose');
const RFModel  = require('./models/RFModel');

// ── Trained model params ────────────────────────────────────────────────────

const MODEL_PARAMS = {
  "feature_names": [
    "semester",
    "year_of_study",
    "age",
    "gender",
    "cgpa",
    "sem1_grade",
    "sem2_grade",
    "admission_grade",
    "internal_marks_avg",
    "external_marks_avg",
    "failed_subjects",
    "attendance_pct",
    "ca_avg_pct",
    "midterm_avg_pct",
    "attendance_avg_pct",
    "absences_count",
    "family_income_level",
    "scholarship_holder",
    "fees_paid_on_time",
    "is_debtor",
    "internet_access",
    "hometown_type",
    "travel_time",
    "study_hours_per_week",
    "assignment_completion",
    "sleep_hours",
    "motivation_level",
    "social_media_hours",
    "going_out_frequency",
    "exercise_frequency",
    "extracurricular",
    "part_time_job",
    "stress_level",
    "anxiety_score",
    "depression_score",
    "health_rating",
    "parent_education_level"
  ],
  "scaler_mean": [
    3.0,
    2.0,
    20.927,
    0.495,
    2.79577,
    2.784600000000002,
    2.77653,
    2.7983099999999994,
    69.5874,
    69.13170000000004,
    0.638,
    77.08439999999995,
    61.61235999999999,
    60.2345,
    77.70307000000004,
    1.328,
    0.956,
    0.483,
    0.527,
    0.274,
    0.777,
    0.0,
    49.625,
    7.006700000000001,
    70.23379999999995,
    6.805699999999996,
    7.5886000000000005,
    2.993400000000005,
    2.4728999999999983,
    2.3945999999999974,
    0.478,
    0.33,
    4.8594,
    4.032500000000004,
    3.776400000000001,
    7.73079999999999,
    2.066
  ],
  "scaler_std": [
    1.0,
    1.0,
    1.4070078180308703,
    0.49997499937496587,
    0.8053260253462569,
    0.8244611816210627,
    0.8308776438802532,
    0.8317103124886691,
    21.097519314838884,
    21.357920898579987,
    0.8537892011497923,
    14.28945753484015,
    17.402749611207984,
    17.213461585340717,
    12.48223488302877,
    1.5609023031567322,
    0.817351821433096,
    0.49971091643069476,
    0.4992704677827405,
    0.4460089685196892,
    0.41625833324992034,
    1.0,
    23.21943959272058,
    2.3916992097669847,
    20.171879871742235,
    0.958925184777207,
    1.631536098282843,
    1.3057474640986275,
    1.4252142260025336,
    1.4487756348034009,
    0.4995157655169658,
    0.4702127178203534,
    1.7724140712598708,
    1.7456442220567172,
    1.6408482684270338,
    1.4323447071148725,
    1.3927110253028088
  ],
  "coef": [
    [
      0.0,
      0.0,
      0.19879983865331344,
      0.40415169177803173,
      -0.0492504018109932,
      0.06523584156579595,
      -0.12215493706990231,
      -0.13284166128718333,
      1.334759747210131,
      0.24479299244656127,
      -0.670460659867995,
      2.0772694213706986,
      0.8465894710380331,
      -0.6994042756815508,
      -0.1902086375338546,
      0.18664267105445748,
      0.014166149712989207,
      0.01676475228896428,
      0.10304860273862951,
      0.18993070091465158,
      0.07708171663413274,
      0.0,
      0.035305805964462054,
      -0.14247264260914722,
      -0.10592889493534266,
      0.6987649281380535,
      -0.18017244537704916,
      -0.008680050930146305,
      -0.2011272391121222,
      -0.28747135284113856,
      -0.12906371687140056,
      0.10598322601877079,
      -1.4789131620615863,
      -1.4547034858219683,
      -1.316698963037209,
      0.18429024274369665,
      -0.010183322906091311
    ],
    [
      0.0,
      0.0,
      0.0034128070329399805,
      -0.1337825611315046,
      -0.4766244386002962,
      0.4246689412908212,
      0.3791882173278059,
      -0.0839390788148248,
      0.19660477675625807,
      -0.02958446069379494,
      -0.8191149919379729,
      0.9772371258214068,
      -0.2761911471638124,
      0.5816988430349377,
      -0.2904876710307089,
      -0.12771022616188113,
      0.022273505312604282,
      -0.07045891625857967,
      -0.015473832251341607,
      -0.0411233913966875,
      -0.10518968085544304,
      0.0,
      -0.05466453927946369,
      0.14154370005954667,
      -0.08982241873145012,
      -0.40743199812808467,
      0.2760562005278388,
      -0.02585980793496776,
      0.16969618114000914,
      0.11954746909478298,
      0.016002567565813676,
      -0.1730985099590295,
      0.4613417807956373,
      0.37915264334287485,
      0.3930626636825279,
      -0.17451076125525772,
      -0.12787919535198383
    ],
    [
      0.0,
      0.0,
      -0.20221264568625172,
      -0.27036913064652635,
      0.5258748404112856,
      -0.4899047828566197,
      -0.25703328025790506,
      0.21678074010200943,
      -1.5313645239663962,
      -0.21520853175276292,
      1.4895756518059722,
      -3.054506547192106,
      -0.5703983238742205,
      0.11770543264661211,
      0.48069630856456413,
      -0.058932444892574744,
      -0.036439655025590545,
      0.05369416396961343,
      -0.08757477048728848,
      -0.14880730951796228,
      0.028107964221310865,
      0.0,
      0.019358733315001618,
      0.0009289425495997536,
      0.19575131366678913,
      -0.29133293000997035,
      -0.0958837551507868,
      0.03453985886511619,
      0.03143105797211432,
      0.16792388374635442,
      0.11306114930558271,
      0.06711528394025562,
      1.0175713812659515,
      1.0755508424790903,
      0.9236362993546838,
      -0.009779481488438501,
      0.13806251825807928
    ]
  ],
  "intercept": [
    -7.8303918031958295,
    2.6485312943178148,
    5.181860508878059
  ],
  "classes": [
    0,
    1,
    2
  ],
  "class_names": [
    "low",
    "medium",
    "high"
  ],
  "n_features": 37,
  "training_accuracy": 0.939,
  "family_income_map": {
    "low": 0,
    "medium": 1,
    "high": 2
  },
  "parent_edu_map": {
    "none": 0,
    "high_school": 1,
    "bachelor": 2,
    "master": 3,
    "phd": 4
  }
};

// ───────────────────────────────────────────────────────────────────────────

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB');

    // Deactivate all existing models
    await RFModel.updateMany({is_active: true}, {is_active: false});

    // Use upsert so re-running seed doesn't crash with duplicate key error
    const doc = await RFModel.findOneAndUpdate(
      { version: 'rf-lr-v2.0' },
      {
      version:           'rf-lr-v2.0',
      feature_names:     MODEL_PARAMS.feature_names,
      n_features:        MODEL_PARAMS.n_features,
      scaler_mean:       MODEL_PARAMS.scaler_mean,
      scaler_std:        MODEL_PARAMS.scaler_std,
      coef:              MODEL_PARAMS.coef,
      intercept:         MODEL_PARAMS.intercept,
      classes:           MODEL_PARAMS.classes,
      class_names:       MODEL_PARAMS.class_names,
      family_income_map: MODEL_PARAMS.family_income_map,
      parent_edu_map:    MODEL_PARAMS.parent_edu_map,
      training_accuracy: MODEL_PARAMS.training_accuracy,
      trained_on_samples: 1000,
      is_active:         true,
      notes:             'LR trained on RF predictions from student_risk_RF_predictions CSV. 93.9% match accuracy.',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log('✅ Model seeded successfully!');
    console.log('   version  :', doc.version);
    console.log('   accuracy :', (doc.training_accuracy * 100).toFixed(1) + '%');
    console.log('   features :', doc.n_features);
    console.log('   _id      :', doc._id);
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });