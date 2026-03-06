[
  {
    "id": 0,
    "title": "Setup Project Backbone",
    "description": "Create foundational structure: main.jsx, App.jsx, and config files. Use ONLY .jsx files.",
    "dependencies": [],
    "isBackboneSetup": true,
    "projectType": {
      "language": "javascript",
      "framework": "vanilla",
      "libraries": [],
      "fileExtensions": "jsx",
      "needsBackboneSetup": false
    }
  },
  {
    "id": 1,
    "title": "Core Component",
    "description": "Implement main feature: Create a Go project structure for a geolocation safety analyzer CLI. Include:\n- go.mod with dependen...",
    "dependencies": [
      "Setup Project Backbone"
    ],
    "acceptanceCriteria": [
      "Basic functionality works",
      "All .jsx files consistent"
    ]
  },
  {
    "id": 2,
    "title": "Add Features",
    "description": "Add additional features and polish",
    "dependencies": [
      "Core Component"
    ],
    "acceptanceCriteria": [
      "All features working",
      "Build succeeds",
      "No errors"
    ]
  }
]